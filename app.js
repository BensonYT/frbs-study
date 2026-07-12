// Firebase Web SDK integration & Word Cloud Logic
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { 
  getFirestore, 
  collection, 
  addDoc, 
  onSnapshot, 
  serverTimestamp 
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// Firebase configuration using retrieved project settings
const firebaseConfig = {
  projectId: "frbs-study",
  appId: "1:281170973583:web:7b3325692a871486e131fa",
  storageBucket: "frbs-study.firebasestorage.app",
  apiKey: "AIzaSyCTj0g0Y8y18mmKi2n67wOI0ZFmRMC3_MY",
  authDomain: "frbs-study.firebaseapp.com",
  messagingSenderId: "281170973583",
  projectNumber: "281170973583"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const wordsCollection = collection(db, 'wordcloud_words');

// DOM Elements
const wordForm = document.getElementById('word-form');
const wordInput = document.getElementById('word-input');
const charCount = document.getElementById('char-count');
const submitBtn = document.getElementById('submit-btn');
const successAlert = document.getElementById('success-alert');
const errorAlert = document.getElementById('error-alert');
const connectionStatus = document.getElementById('connection-status');
const canvas = document.getElementById('word-cloud-canvas');
const emptyState = document.getElementById('cloud-empty-state');
const refreshBtn = document.getElementById('refresh-cloud-btn');

// Stats DOM Elements
const totalSubmissionsEl = document.getElementById('stat-total-submissions');
const uniqueWordsEl = document.getElementById('stat-unique-words');
const mostPopularEl = document.getElementById('stat-most-popular');

// State Variables
let wordList = []; // Array of [word, weight]
let rawSubmissionsCount = 0;

// Update character counter as user types
wordInput.addEventListener('input', () => {
  charCount.textContent = wordInput.value.length;
});

// Setup Canvas Size
function initCanvasSize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  // Set canvas size based on device pixel ratio to keep text sharp
  const dpr = window.devicePixelRatio || 1;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  
  // Scale context to draw sharp text
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
}

// Draw the Word Cloud using WordCloud2.js
function drawWordCloud() {
  if (wordList.length === 0) {
    emptyState.classList.remove('hidden');
    // Clear canvas
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  
  emptyState.classList.add('hidden');
  
  // Determine layout dimensions
  const layoutWidth = canvas.width / (window.devicePixelRatio || 1);
  
  // Calculate size factor based on total word frequency count
  // to ensure words don't overflow the canvas
  const maxWeight = Math.max(...wordList.map(item => item[1]));
  
  WordCloud(canvas, {
    list: wordList,
    gridSize: Math.round(10 * (layoutWidth / 1024)),
    weightFactor: function (weight) {
      // Normalization and scaling: largest word will be around 75px, smallest 14px
      const scale = maxWeight > 1 ? (weight - 1) / (maxWeight - 1) : 0;
      return Math.round(14 + scale * 50);
    },
    fontFamily: 'Outfit, Noto Sans TC, sans-serif',
    fontWeight: '600',
    color: function () {
      // Harmonic glowing palette for dark mode
      const colors = [
        '#6366f1', // Indigo
        '#818cf8', // Light Indigo
        '#ec4899', // Pink
        '#f472b6', // Light Pink
        '#3b82f6', // Blue
        '#60a5fa', // Light Blue
        '#a855f7', // Purple
        '#c084fc', // Light Purple
        '#14b8a6', // Teal
        '#2dd4bf'  // Light Teal
      ];
      return colors[Math.floor(Math.random() * colors.length)];
    },
    backgroundColor: 'transparent',
    rotateRatio: 0.35,
    rotationSteps: 2,
    minRotation: -Math.PI / 4, // -45 deg
    maxRotation: Math.PI / 4,  // 45 deg
    shuffle: true,
    ellipticity: 0.65,
    drawOutOfBound: false // Hide words that cannot fit
  });
}

// Real-time Firestore sync
let isInitialLoad = true;
const unsubscribe = onSnapshot(wordsCollection, (snapshot) => {
  // Update connection status
  const statusDot = connectionStatus.querySelector('.status-dot');
  const statusText = connectionStatus.querySelector('.status-text');
  statusDot.className = 'status-dot pulsing';
  statusText.textContent = '已連線至 Firebase';
  
  rawSubmissionsCount = snapshot.size;
  
  // Process raw documents into word frequencies
  const frequencyMap = {};
  
  snapshot.forEach((doc) => {
    const data = doc.data();
    if (data.word) {
      // Trim and format to title case/standardization (case-insensitive count)
      const word = data.word.trim();
      const key = word.toLowerCase();
      
      if (!frequencyMap[key]) {
        frequencyMap[key] = {
          originalText: word,
          count: 0
        };
      }
      frequencyMap[key].count += 1;
    }
  });
  
  // Convert map to [ [word, weight], ... ] sorted by weight desc
  const sortedWords = Object.values(frequencyMap)
    .map(item => [item.originalText, item.count])
    .sort((a, b) => b[1] - a[1]);
  
  wordList = sortedWords;
  
  // Update Stats in real-time
  totalSubmissionsEl.textContent = rawSubmissionsCount;
  uniqueWordsEl.textContent = Object.keys(frequencyMap).length;
  
  if (sortedWords.length > 0) {
    const topWord = sortedWords[0][0];
    const topWordCount = sortedWords[0][1];
    mostPopularEl.textContent = `${topWord} (${topWordCount}次)`;
  } else {
    mostPopularEl.textContent = '-';
  }
  
  // Draw / Redraw the cloud
  drawWordCloud();
  
  isInitialLoad = false;
}, (error) => {
  console.error("Firestore sync error: ", error);
  const statusDot = connectionStatus.querySelector('.status-dot');
  const statusText = connectionStatus.querySelector('.status-text');
  statusDot.className = 'status-dot error';
  statusText.textContent = '連線錯誤: ' + error.message;
});

// Handle form submission (Add word to Firestore)
wordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const word = wordInput.value.trim();
  if (!word) return;
  
  // Disable button to prevent double-submit
  submitBtn.disabled = true;
  
  try {
    // Add word to Firestore collection
    await addDoc(wordsCollection, {
      word: word,
      created_at: serverTimestamp()
    });
    
    // Show success alert
    successAlert.classList.remove('hidden');
    wordInput.value = '';
    charCount.textContent = '0';
    
    // Hide success alert after 3 seconds
    setTimeout(() => {
      successAlert.classList.add('hidden');
    }, 3000);
  } catch (error) {
    console.error("Error adding document: ", error);
    errorAlert.classList.remove('hidden');
    setTimeout(() => {
      errorAlert.classList.add('hidden');
    }, 3000);
  } finally {
    submitBtn.disabled = false;
  }
});

// Manual refresh trigger
refreshBtn.addEventListener('click', () => {
  drawWordCloud();
});

// Handle canvas resizing
let resizeTimeout;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(() => {
    initCanvasSize();
    drawWordCloud();
  }, 300);
});

// Page Initialization
window.addEventListener('DOMContentLoaded', () => {
  initCanvasSize();
  drawWordCloud();
});
