// js/student-report.js
let allData = [];

document.addEventListener('DOMContentLoaded', function() {
    if (!requireAuth()) return;

    const user = getCurrentUser();
    if (user.role !== 'student') {
        window.location.href = '../teacher/dashboard.html';
        return;
    }

    document.getElementById('userWelcome').textContent = `Welcome, ${user.name}`;
    setupFilters();
    loadReportData();
});

function setupFilters() {
    const user = getCurrentUser();
    const subjectFilter = document.getElementById('subjectFilter');
    if (!user.subjects || !Array.isArray(user.subjects)) return;

    user.subjects.forEach(subject => {
        const option = document.createElement('option');
        option.value = subject;
        option.textContent = subject;
        subjectFilter.appendChild(option);
    });

    document.getElementById('applyFilterBtn').addEventListener('click', applyFilters);
}

async function loadReportData() {
    const user = getCurrentUser();
    try {
        const response = await fetch(`${API_URL}/student/${user.rollNumber}/report`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });

        if (!response.ok) throw new Error('Failed to load report data');

        const data = await response.json();
        
        // ✨ UPDATED: Sort by date (descending) and then by period (ascending)
        allData = data.attendance_history.sort((a, b) => {
            const dateComparison = new Date(b.date) - new Date(a.date);
            if (dateComparison !== 0) {
                return dateComparison; // Sort by date first
            }
            // If dates are the same, sort by period
            return (a.period || 0) - (b.period || 0);
        });

        applyFilters();

    } catch (error) {
        console.error(error);
        alert('Failed to load report data');
    }
}

function applyFilters() {
    const subject = document.getElementById('subjectFilter').value;
    const status = document.getElementById('statusFilter').value;
    const startDate = document.getElementById('startDateFilter').value;
    const endDate = document.getElementById('endDateFilter').value;

    let filteredData = allData;

    if (subject) {
        filteredData = filteredData.filter(record => record.subject === subject);
    }
    if (status) {
        filteredData = filteredData.filter(record => record.status === status);
    }
    if (startDate) {
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0); // Normalize to the beginning of the day
        filteredData = filteredData.filter(record => new Date(record.date) >= start);
    }
    if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999); // Normalize to the end of the day
        filteredData = filteredData.filter(record => new Date(record.date) <= end);
    }

    updateTable(filteredData);
    updateSummaryStats(filteredData);
}

function updateTable(data) {
    const tbody = document.getElementById('attendanceTableBody');
    tbody.innerHTML = '';

    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-gray-500">No records found.</td></tr>`;
        return;
    }

    data.forEach(record => {
        const tr = document.createElement('tr');
        const statusClass = record.status === 'Present' ? 'text-green-600' : 'text-red-600';

        // ✨ UPDATED: Format the date as DD-MM-YYYY
        const date = new Date(record.date);
        const day = date.getDate().toString().padStart(2, '0');
        const month = (date.getMonth() + 1).toString().padStart(2, '0'); // Month is 0-indexed
        const year = date.getFullYear();
        const formattedDate = `${day}-${month}-${year}`;

        tr.innerHTML = `
            <td class="px-6 py-4 whitespace-nowrap">${formattedDate}</td>
            <td class="px-6 py-4 whitespace-nowrap">${record.subject}</td>
            <td class="px-6 py-4 whitespace-nowrap">${record.period || 'N/A'}</td>
            <td class="px-6 py-4 whitespace-nowrap font-semibold ${statusClass}">${record.status}</td>
        `;
        tbody.appendChild(tr);
    });
}

function updateSummaryStats(data) {
    const total = data.length;
    const present = data.filter(r => r.status === 'Present').length;
    const absent = total - present;
    const percentage = total > 0 ? Math.round((present / total) * 100) : 0;

    document.getElementById('totalClasses').textContent = total;
    document.getElementById('presentClasses').textContent = present;
    document.getElementById('absentClasses').textContent = absent;
    document.getElementById('attendancePercent').textContent = `${percentage}%`;

    const startRecord = total > 0 ? 1 : 0;
    document.getElementById('startRecord').textContent = startRecord;
    document.getElementById('endRecord').textContent = total;
    document.getElementById('totalRecords').textContent = total;
}