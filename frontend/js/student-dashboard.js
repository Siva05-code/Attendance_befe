document.addEventListener('DOMContentLoaded', function() {
    if (!requireAuth()) return;

    const user = getCurrentUser();
    if (user.role !== 'student') {
        window.location.href = '../teacher/dashboard.html';
        return;
    }
    
    document.getElementById('userWelcome').textContent = `Welcome, ${user.name}`;
    loadStudentInfo(user);
});

async function loadStudentInfo(user) {
    if (!user.rollNumber) {
        alert('Invalid user data. Please login again.');
        logout();
        return;
    }

    try {
        const response = await fetch(`${API_URL}/student/${user.rollNumber}/dashboard`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });

        if (!response.ok) throw new Error('Failed to load dashboard data');
        const data = await response.json();

        document.getElementById('studentName').textContent = user.name;
        document.getElementById('studentRoll').textContent = user.rollNumber;
        document.getElementById('attendancePercentage').textContent = `${data.overall_attendance}%`;

        if (data.attendance_overview) {
            renderAttendanceChart(data.attendance_overview);
        }
        if (data.subjects && data.subjects.length > 0) {
            populateSubjectsList(data.subjects);
        }
        if (data.recent_attendance && data.recent_attendance.length > 0) {
            populateRecentAttendance(data.recent_attendance);
        }

    } catch (error) {
        console.error(error);
        alert('Failed to load dashboard data');
    }
}

function renderAttendanceChart(attendanceOverview) {
    const ctx = document.getElementById('attendanceChart').getContext('2d');
    
    // Register the plugin globally for all charts on this page
    Chart.register(ChartDataLabels);

    new Chart(ctx, {
        type: 'pie',
        data: {
            labels: ['Present', 'Absent'],
            datasets: [{
                data: [attendanceOverview.present, attendanceOverview.absent],
                backgroundColor: ['#10B981', '#EF4444'],
                hoverBackgroundColor: ['#059669', '#DC2626'],
                borderColor: '#fff',
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                },
                // Configuration for the datalabels plugin
                datalabels: {
                    formatter: (value, ctx) => {
                        const datapoints = ctx.chart.data.datasets[0].data;
                        const total = datapoints.reduce((total, datapoint) => total + datapoint, 0);
                        const percentage = (value / total * 100);
                        // Don't show the label if the percentage is 0
                        return percentage > 0 ? percentage.toFixed(1) + '%' : '';
                    },
                    color: '#fff',
                    font: {
                        weight: 'bold',
                        size: 16,
                    }
                }
            }
        }
    });
}

function populateSubjectsList(subjects) {
    const container = document.getElementById('subjectsList');
    container.innerHTML = '';
    subjects.forEach(subj => {
        const div = document.createElement('div');
        div.className = 'bg-gray-100 p-3 rounded-lg text-gray-800 font-medium';
        div.textContent = subj;
        container.appendChild(div);
    });
}

function populateRecentAttendance(recentAttendance) {
    const tbody = document.getElementById('recentAttendanceTable');
    tbody.innerHTML = '';
    recentAttendance.forEach(record => {
        const tr = document.createElement('tr');
        const statusClass = record.status === 'Present' ? 'text-green-600' : 'text-red-600';
        tr.innerHTML = `
            <td class="px-6 py-4">${new Date(record.date).toLocaleDateString()}</td>
            <td class="px-6 py-4">${record.subject}</td>
            <td class="px-6 py-4 font-semibold ${statusClass}">${record.status}</td>
        `;
        tbody.appendChild(tr);
    });
}
