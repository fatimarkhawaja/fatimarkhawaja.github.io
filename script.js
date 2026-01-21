// Tab Navigation
document.addEventListener('DOMContentLoaded', function() {
    initTabNavigation();
    loadPrayerTimes();
    displayDailyCuisine();
});

// Tab Navigation Function
function initTabNavigation() {
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    tabButtons.forEach(button => {
        button.addEventListener('click', () => {
            // Remove active class from all buttons and contents
            tabButtons.forEach(btn => btn.classList.remove('active'));
            tabContents.forEach(content => content.classList.remove('active'));

            // Add active class to clicked button
            button.classList.add('active');

            // Show corresponding content
            const tabId = button.getAttribute('data-tab') + '-tab';
            const tabContent = document.getElementById(tabId);
            if (tabContent) {
                tabContent.classList.add('active');
            }
        });
    });
}

// Prayer Times Function
async function loadPrayerTimes() {
    try {
        // Stanford University coordinates
        const latitude = 37.4275;
        const longitude = -122.1697;

        // Get current date
        const today = new Date();
        const year = today.getFullYear();
        const month = today.getMonth() + 1;
        const day = today.getDate();

        // Using Aladhan API (reliable Islamic prayer times API)
        const apiUrl = `https://api.aladhan.com/v1/calendar/${year}/${month}?latitude=${latitude}&longitude=${longitude}&method=2`;

        const response = await fetch(apiUrl);
        const data = await response.json();

        if (data.code === 200 && data.data) {
            // Get today's prayer times
            const todayData = data.data.find(d => parseInt(d.date.gregorian.day) === day);

            if (todayData && todayData.timings) {
                const timings = todayData.timings;

                // Update prayer times in the UI
                updatePrayerTime('fajr-time', timings.Fajr);
                updatePrayerTime('sunrise-time', timings.Sunrise);
                updatePrayerTime('dhuhr-time', timings.Dhuhr);
                updatePrayerTime('asr-time', timings.Asr);
                updatePrayerTime('maghrib-time', timings.Maghrib);
                updatePrayerTime('isha-time', timings.Isha);
            }
        }
    } catch (error) {
        console.error('Error fetching prayer times:', error);
        // Set fallback prayer times
        setFallbackPrayerTimes();
    }
}

function updatePrayerTime(elementId, time) {
    const element = document.getElementById(elementId);
    if (element && time) {
        // Remove timezone info if present (e.g., "05:30 (PST)")
        const cleanTime = time.split(' ')[0];
        // Convert to 12-hour format
        element.textContent = convertTo12Hour(cleanTime);
    }
}

function convertTo12Hour(time24) {
    const [hours, minutes] = time24.split(':');
    const hour = parseInt(hours);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const hour12 = hour % 12 || 12;
    return `${hour12}:${minutes} ${ampm}`;
}

function setFallbackPrayerTimes() {
    // Approximate prayer times for Stanford during Ramadan (March-April)
    updatePrayerTime('fajr-time', '05:30');
    updatePrayerTime('sunrise-time', '06:50');
    updatePrayerTime('dhuhr-time', '13:15');
    updatePrayerTime('asr-time', '16:45');
    updatePrayerTime('maghrib-time', '19:30');
    updatePrayerTime('isha-time', '20:45');
}

// Daily Cuisine Rotation
function displayDailyCuisine() {
    const cuisines = [
        { name: 'Middle Eastern Night', emoji: '🥙', day: 0 }, // Sunday
        { name: 'South Asian Cuisine', emoji: '🍛', day: 1 }, // Monday
        { name: 'Mediterranean Feast', emoji: '🫔', day: 2 }, // Tuesday
        { name: 'Turkish Delights', emoji: '🥘', day: 3 }, // Wednesday
        { name: 'North African Flavors', emoji: '🍲', day: 4 }, // Thursday
        { name: 'Community Potluck', emoji: '🍽️', day: 5 }, // Friday
        { name: 'International Fusion', emoji: '🌮', day: 6 }  // Saturday
    ];

    const today = new Date().getDay();
    const todayCuisine = cuisines[today];

    const cuisineContent = document.getElementById('daily-cuisine');
    if (cuisineContent && todayCuisine) {
        cuisineContent.innerHTML = `
            <span class="cuisine-emoji">${todayCuisine.emoji}</span>
            <p class="cuisine-name">${todayCuisine.name}</p>
        `;
    }
}

// Smooth scroll for anchor links
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        e.preventDefault();
        const target = document.querySelector(this.getAttribute('href'));
        if (target) {
            target.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });
        }
    });
});

// Add loading animation for prayer times
function showLoadingState() {
    const prayerTimeElements = [
        'fajr-time', 'sunrise-time', 'dhuhr-time',
        'asr-time', 'maghrib-time', 'isha-time'
    ];

    prayerTimeElements.forEach(id => {
        const element = document.getElementById(id);
        if (element) {
            element.textContent = '⏳...';
        }
    });
}

// Initialize loading state
showLoadingState();
