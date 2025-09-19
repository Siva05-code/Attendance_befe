document.addEventListener('DOMContentLoaded', function() {
    if (!requireAuth()) return;
    
    const user = getCurrentUser();
    if (user.role !== 'teacher') {
        window.location.href = '../student/dashboard.html';
        return;
    }
    
    loadTeacherInfo();
    loadTodaySummary();
    loadSubjects();
    loadRecentActivity();
});

function loadTeacherInfo() {
    const user = getCurrentUser();
    document.getElementById('userWelcome').textContent = `Welcome, ${user.name}`;
    document.getElementById('teacherInfo').textContent = `Welcome ${user.name}, manage your classes and track attendance.`;
}

async function loadTodaySummary() {
    const presentListContainer = document.getElementById('presentTodayList');
    const absentListContainer = document.getElementById('absentTodayList');
    presentListContainer.innerHTML = '';
    absentListContainer.innerHTML = '';

    try {
        const response = await fetch(`${API_URL}/attendance/summary/today`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });
        if (!response.ok) throw new Error("Could not fetch today's summary.");

        const summaryData = await response.json();
        
        // --- CALCULATE AND POPULATE TOTALS FOR THE CARDS ---
        let totalPresent = 0;
        let totalAbsent = 0;
        summaryData.forEach(item => {
            totalPresent += item.presentCount;
            totalAbsent += item.absentCount;
        });

        const totalStudents = totalPresent + totalAbsent;
        const attendanceRate = totalStudents > 0 ? Math.round((totalPresent / totalStudents) * 100) : 0;
        
        document.getElementById('presentTodayTotal').textContent = totalPresent;
        document.getElementById('absentTodayTotal').textContent = totalAbsent;
        document.getElementById('totalClasses').textContent = summaryData.length;
        document.getElementById('attendanceRate').textContent = `${attendanceRate}%`;
        
        // --- POPULATE THE DETAILED LISTS INSIDE THE CARDS ---
        if (summaryData.length === 0) {
            presentListContainer.innerHTML = '<p class="text-xs text-gray-500 text-center">No classes recorded.</p>';
            absentListContainer.innerHTML = '<p class="text-xs text-gray-500 text-center">No classes recorded.</p>';
            return;
        }

        summaryData.forEach(item => {
            // Add to present list if there are present students
            if (item.presentCount > 0) {
                const presentDiv = document.createElement('div');
                presentDiv.className = 'flex justify-between items-center text-xs';
                presentDiv.innerHTML = `
                    <p class="text-gray-700">${item.subject} - P${item.period}</p>
                    <p class="font-semibold text-green-600">${item.presentCount}</p>
                `;
                presentListContainer.appendChild(presentDiv);
            }

            // Add to absent list if there are absent students
            if (item.absentCount > 0) {
                const absentDiv = document.createElement('div');
                absentDiv.className = 'flex justify-between items-center text-xs';
                absentDiv.innerHTML = `
                    <p class="text-gray-700">${item.subject} - P${item.period}</p>
                    <p class="font-semibold text-red-600">${item.absentCount}</p>
                `;
                absentListContainer.appendChild(absentDiv);
            }
        });

    } catch (error) {
        console.error('Error loading today summary:', error);
        // Reset cards on error
        document.getElementById('presentTodayTotal').textContent = '0';
        document.getElementById('absentTodayTotal').textContent = '0';
        document.getElementById('totalClasses').textContent = '0';
        document.getElementById('attendanceRate').textContent = '0%';
    }
}

async function loadSubjects() {
    const subjectsList = document.getElementById('subjectsList');
    subjectsList.innerHTML = '';

    try {
        const response = await fetch(`${API_URL}/teacher/subjects-overview`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });
        if (!response.ok) throw new Error("Could not load subject list.");
        
        const subjects = await response.json();

        if (subjects.length === 0) {
            subjectsList.innerHTML = '<p class="text-gray-500 p-4">No subjects found.</p>';
            return;
        }

        subjects.forEach(subjectInfo => {
            const subjectLink = document.createElement('a');
            subjectLink.href = `roster.html?subject=${encodeURIComponent(subjectInfo.subject)}`;
            subjectLink.className = 'flex justify-between items-center p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition duration-200 cursor-pointer';
            subjectLink.innerHTML = `
                <div>
                    <h4 class="font-medium text-gray-900">${subjectInfo.subject}</h4>
                    <p class="text-sm text-gray-600">${subjectInfo.studentCount} students enrolled</p>
                </div>
                <div class="text-sm font-medium text-primary hover:text-secondary">
                    See Enrolled Students
                </div>
            `;
            subjectsList.appendChild(subjectLink);
        });
    } catch (error) {
        console.error('Error loading subjects:', error);
        subjectsList.innerHTML = '<p class="text-red-500 p-4">Failed to load subjects.</p>';
    }
}

async function loadRecentActivity() {
    const activityList = document.getElementById('recentActivity');
    activityList.innerHTML = '';
    
    try {
        const response = await fetch(`${API_URL}/activity/recent`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });
        if (!response.ok) throw new Error('Failed to fetch recent activity');

        const recentActivity = await response.json();

        if (recentActivity.length === 0) {
            activityList.innerHTML = '<p class="text-gray-500 text-center py-4">No recent activity</p>';
            return;
        }

        recentActivity.forEach(activity => {
            const activityDiv = document.createElement('div');
            activityDiv.className = 'flex items-start space-x-3 p-3';
            
            const iconClass = getActivityIcon(activity.type);
            const timeAgo = getTimeAgo(activity.timestamp);
            
            activityDiv.innerHTML = `
                <div class="flex-shrink-0">
                    <div class="w-8 h-8 ${iconClass.bg} rounded-full flex items-center justify-center">
                        ${iconClass.svg}
                    </div>
                </div>
                <div class="flex-1 min-w-0">
                    <p class="text-sm text-gray-900">${activity.description}</p>
                    <p class="text-xs text-gray-500">${timeAgo}</p>
                </div>
            `;
            activityList.appendChild(activityDiv);
        });

    } catch (error) {
        console.error('Error loading recent activity:', error);
        activityList.innerHTML = '<p class="text-red-500 text-center py-4">Could not load activity.</p>';
    }
}

// Helper functions (getActivityIcon, getTimeAgo) remain the same
function getActivityIcon(type) {
    const icons = {
        upload: { bg: 'bg-blue-100', svg: '<svg class="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"></path></svg>' },
        attendance: { bg: 'bg-green-100', svg: '<svg class="w-4 h-4 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>' },
        report: { bg: 'bg-purple-100', svg: '<svg class="w-4 h-4 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>' }
    };
    return icons[type] || icons.attendance;
}

function getTimeAgo(timestamp) {
    const now = new Date();
    const time = new Date(timestamp);
    const diffInSeconds = Math.floor((now - time) / 1000);
    if (diffInSeconds < 60) return 'Just now';
    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) return `${diffInMinutes} minute${diffInMinutes > 1 ? 's' : ''} ago`;
    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours} hour${diffInHours > 1 ? 's' : ''} ago`;
    const diffInDays = Math.floor(diffInHours / 24);
    return `${diffInDays} day${diffInDays > 1 ? 's' : ''} ago`;
}

