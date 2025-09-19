// js/teacher-summary.js

// Use a global variable to hold the chart instance
let attendanceChart;

document.addEventListener('DOMContentLoaded', function() {
    if (!requireAuth()) return;
    
    const user = getCurrentUser();
    if (user.role !== 'teacher') {
        window.location.href = '../student/dashboard.html';
        return;
    }
    
    initializePage();
    setupEventListeners();
});

function initializePage() {
    const user = getCurrentUser();
    document.getElementById('userWelcome').textContent = `Welcome, ${user.name}`;
    document.getElementById('summaryDate').valueAsDate = new Date();
    loadSummary(); // Load today's summary by default
}

function setupEventListeners() {
    document.getElementById('dateRange').addEventListener('change', function() {
        const range = this.value;
        const dateInput = document.getElementById('summaryDate');
        const today = new Date();
        
        switch(range) {
            case 'today': dateInput.valueAsDate = today; break;
            case 'yesterday': 
                const y = new Date(today); 
                y.setDate(today.getDate() - 1); 
                dateInput.valueAsDate = y; 
                break;
            // Additional cases for week/month can be refined
        }
        
        if (range) loadSummary();
    });
}

async function loadSummary() {
    const selectedDate = document.getElementById('summaryDate').value;
    if (!selectedDate) { 
        alert('Please select a date'); 
        return; 
    }
    
    try {
        const response = await fetch(`${API_URL}/attendance/summary/${selectedDate}`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });
        if (!response.ok) throw new Error('Failed to load summary');

        const summaryData = await response.json();

        // ✨ CORRECTED SORT LOGIC: This now correctly parses the period number from the 'time' string.
        summaryData.classes.sort((a, b) => {
            const periodA = parseInt(a.time.split(' ')[1] || 0);
            const periodB = parseInt(b.time.split(' ')[1] || 0);
            return periodA - periodB;
        });
        
        displaySummaryStats(summaryData);
        renderAttendanceChart(summaryData.classes);
        displayClassesList(summaryData.classes);
        displaySummaryTable(summaryData.classes);
        
        document.getElementById('summaryEmptyState').classList.add('hidden');
        document.getElementById('summaryTable').classList.remove('hidden');

    } catch (error) {
        console.error('Error loading summary:', error);
        alert(error.message);
        document.getElementById('summaryEmptyState').classList.remove('hidden');
        document.getElementById('summaryTable').classList.add('hidden');
    }
}

function displaySummaryStats(data) {
    document.getElementById('attendanceRateSum').textContent = `${data.overallAttendanceRate}%`;
}

function renderAttendanceChart(classes) {
    const ctx = document.getElementById('attendanceChart').getContext('2d');

    if (attendanceChart) {
        attendanceChart.destroy();
    }

    if (!classes || classes.length === 0) {
        return; 
    }

    const labels = classes.map(cls => `${cls.subject} (${cls.time})`);
    const data = classes.map(cls => cls.attendancePercentage);

    attendanceChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Attendance %',
                data: data,
                backgroundColor: 'rgba(59, 130, 246, 0.5)',
                borderColor: 'rgba(59, 130, 246, 1)',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    ticks: {
                        callback: function(value) {
                            return value + '%'
                        }
                    }
                }
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return ` Attendance: ${context.parsed.y}%`;
                        }
                    }
                }
            }
        }
    });
}

function displayClassesList(classes) {
    const list = document.getElementById('classesList');
    list.innerHTML = '';
    if (!classes || classes.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-center py-4">No classes found for this date.</p>';
        return;
    }
    classes.forEach(cls => {
        const div = document.createElement('div');
        div.className = 'flex justify-between items-center p-3 bg-gray-50 rounded-lg';
        div.innerHTML = `
            <div>
                <h4 class="font-medium text-gray-900">${cls.subject}</h4>
                <p class="text-sm text-gray-600">${cls.time}</p>
            </div>
            <div class="text-sm font-medium text-primary">${cls.attendancePercentage}%</div>
        `;
        list.appendChild(div);
    });
}

function displaySummaryTable(classes) {
    const tableBody = document.getElementById('summaryTableBody');
    tableBody.innerHTML = '';
    if (!classes || classes.length === 0) {
        return;
    }
    classes.forEach(cls => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${cls.subject}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${cls.time}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${cls.totalStudents}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-green-600 font-medium">${cls.present}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-red-600 font-medium">${cls.absent}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-primary">${cls.attendancePercentage}%</td>
        `;
        tableBody.appendChild(row);
    });
}