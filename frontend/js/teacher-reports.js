// js/teacher-reports.js

// Global variables for Chart.js instances
let trendsChart;
let subjectChart;

document.addEventListener('DOMContentLoaded', function() {
    if (!requireAuth()) return;
    
    const user = getCurrentUser();
    if (user.role !== 'teacher') {
        window.location.href = '../student/dashboard.html';
        return;
    }
    
    initializePage(user);
    setupEventListeners();
});

function initializePage(user) {
    document.getElementById('userWelcome').textContent = `Welcome, ${user.name}`;
    
    // Populate subjects dropdown
    const subjectSelect = document.getElementById('reportSubject');
    user.subjects.forEach(subject => {
        const option = document.createElement('option');
        option.value = subject;
        option.textContent = subject;
        subjectSelect.appendChild(option);
    });
    
    // Set default date range (last 30 days)
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(endDate.getDate() - 29);
    document.getElementById('startDate').valueAsDate = startDate;
    document.getElementById('endDate').valueAsDate = endDate;

    // Load initial comparison chart and overall report
    loadOverallReport();
}

function setupEventListeners() {
    document.getElementById('reportSearch').addEventListener('input', filterReportTable);
    document.getElementById('reportSortBy').addEventListener('change', sortReportTable);
    document.getElementById('generateReport').addEventListener('click', handleReportGeneration);
    // ✨ Link to the new export function
    document.getElementById('exportButton').addEventListener('click', exportReport); 
    document.getElementById('printButton').addEventListener('click', printReport);
}

function handleReportGeneration() {
    const subject = document.getElementById('reportSubject').value;
    if (subject) {
        // A specific subject is selected
        loadDetailedReport(subject);
    } else {
        // "All Subjects" is selected
        loadOverallReport();
    }
}

async function loadDetailedReport(subject) {
    const startDate = document.getElementById('startDate').value;
    const endDate = document.getElementById('endDate').value;
    
    if (!startDate || !endDate) { alert('Please select both start and end dates'); return; }
    if (new Date(startDate) > new Date(endDate)) { alert('Start date cannot be after end date'); return; }
    
    // Show/hide relevant sections
    document.getElementById('trendsChart').parentElement.parentElement.style.display = 'block';
    document.getElementById('subjectChart').parentElement.parentElement.style.display = 'none';

    try {
        const response = await fetch(`${API_URL}/reports/detailed`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${getAuthToken()}` },
            body: JSON.stringify({ subject, start_date: startDate, end_date: endDate })
        });
        if (!response.ok) throw new Error((await response.json()).detail || 'Failed to generate report');

        const reportData = await response.json();
        
        renderTrendsChart(reportData.daily_trends, subject);
        displayReportTable(reportData.student_reports);
        updateReportSummary(reportData.student_reports);
        
        document.getElementById('reportEmptyState').classList.add('hidden');
        document.getElementById('reportTable').classList.remove('hidden');

    } catch (error) {
        console.error('Error generating detailed report:', error);
        alert(`Error: ${error.message}`);
        document.getElementById('reportEmptyState').classList.remove('hidden');
        document.getElementById('reportTable').classList.add('hidden');
    }
}

async function loadOverallReport() {
    const startDate = document.getElementById('startDate').value;
    const endDate = document.getElementById('endDate').value;
    if (!startDate || !endDate) { alert('Please select both start and end dates'); return; }
    
    // Show/hide relevant sections for the overall view
    document.getElementById('trendsChart').parentElement.parentElement.style.display = 'none';
    document.getElementById('subjectChart').parentElement.parentElement.style.display = 'block';
    
    try {
        // Fetch both sets of data in parallel for speed
        const [comparisonRes, overallRes] = await Promise.all([
            fetch(`${API_URL}/reports/subject-comparison`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${getAuthToken()}` },
                body: JSON.stringify({ start_date: startDate, end_date: endDate })
            }),
            fetch(`${API_URL}/reports/overall`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${getAuthToken()}` },
                body: JSON.stringify({ start_date: startDate, end_date: endDate })
            })
        ]);

        if (!comparisonRes.ok) throw new Error('Failed to load subject comparison');
        if (!overallRes.ok) throw new Error('Failed to load overall student report');

        const comparisonData = await comparisonRes.json();
        const overallData = await overallRes.json();

        // Render both the chart and the new table
        renderSubjectComparisonChart(comparisonData);
        displayReportTable(overallData);
        updateReportSummary(overallData);

        document.getElementById('reportEmptyState').classList.add('hidden');
        document.getElementById('reportTable').classList.remove('hidden');

    } catch (error) {
        console.error('Error loading overall report:', error);
        alert(error.message);
        document.getElementById('reportTable').classList.add('hidden');
        document.getElementById('reportEmptyState').classList.remove('hidden');
    }
}

function renderTrendsChart(trendData, subject) {
    const ctx = document.getElementById('trendsChart').getContext('2d');
    if (trendsChart) trendsChart.destroy();
    trendsChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: trendData.map(d => d.date),
            datasets: [{
                label: `Attendance Trend for ${subject}`,
                data: trendData.map(d => d.attendancePercentage),
                fill: false,
                borderColor: 'rgb(59, 130, 246)',
                tension: 0.1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { y: { beginAtZero: true, max: 100 } }
        }
    });
}

function renderSubjectComparisonChart(comparisonData) {
    const ctx = document.getElementById('subjectChart').getContext('2d');
    if (subjectChart) subjectChart.destroy();
    subjectChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: comparisonData.map(d => d.subject),
            datasets: [{
                label: 'Overall Attendance %',
                data: comparisonData.map(d => d.attendancePercentage),
                backgroundColor: ['rgba(59, 130, 246, 0.7)', 'rgba(239, 68, 68, 0.7)', 'rgba(22, 163, 74, 0.7)', 'rgba(245, 158, 11, 0.7)', 'rgba(139, 92, 246, 0.7)', 'rgba(236, 72, 153, 0.7)'],
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'top' } }
        }
    });
}

let currentReportData = [];

function displayReportTable(studentReports) {
    currentReportData = studentReports;
    const tableBody = document.getElementById('reportTableBody');
    tableBody.innerHTML = '';
    
    currentReportData.forEach(student => {
        const row = document.createElement('tr');
        const percentage = student.attendancePercentage;

        // Determine classes for text color, background color, and the status text
        let statusTextClass = '';
        let statusBgClass = '';
        let statusText = '';

        if (percentage >= 80) {
            statusTextClass = 'text-green-800';
            statusBgClass = 'bg-green-100';
            statusText = 'Excellent';
        } else if (percentage >= 60) {
            statusTextClass = 'text-yellow-800';
            statusBgClass = 'bg-yellow-100';
            statusText = 'Average';
        } else {
            statusTextClass = 'text-red-800';
            statusBgClass = 'bg-red-100';
            statusText = 'Poor';
        }
        
        row.innerHTML = `
            <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${student.name}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${student.rollNumber}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${student.totalClasses}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-green-600 font-medium">${student.attended}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-red-600 font-medium">${student.missed}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm font-medium ${statusTextClass}">${percentage}%</td>
            <td class="px-6 py-4 whitespace-nowrap">
                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusBgClass} ${statusTextClass}">
                    ${statusText}
                </span>
            </td>
        `;
        tableBody.appendChild(row);
    });
}

function updateReportSummary(studentReports) {
    const totalStudents = studentReports.length;
    const high = studentReports.filter(s => s.attendancePercentage >= 80).length;
    const medium = studentReports.filter(s => s.attendancePercentage >= 60 && s.attendancePercentage < 80).length;
    const low = studentReports.filter(s => s.attendancePercentage < 60).length;
    
    document.getElementById('reportTotalStudents').textContent = totalStudents;
    document.getElementById('reportHighAttendance').textContent = high;
    document.getElementById('reportMediumAttendance').textContent = medium;
    document.getElementById('reportLowAttendance').textContent = low;
}

function filterReportTable() {
    const searchTerm = document.getElementById('reportSearch').value.toLowerCase();
    const rows = document.getElementById('reportTableBody').children;
    Array.from(rows).forEach(row => {
        const name = row.cells[0].textContent.toLowerCase();
        const rollNumber = row.cells[1].textContent.toLowerCase();
        row.style.display = (name.includes(searchTerm) || rollNumber.includes(searchTerm)) ? '' : 'none';
    });
}

function sortReportTable() {
    const sortBy = document.getElementById('reportSortBy').value;
    currentReportData.sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'rollNumber') return a.rollNumber.localeCompare(b.rollNumber);
        if (sortBy === 'attendance') return b.attendancePercentage - a.attendancePercentage;
        return 0;
    });
    displayReportTable(currentReportData);
}

// ✨ UPDATED: This function now generates and downloads a CSV file.
function exportReport() {
    if (currentReportData.length === 0) {
        alert('No report data to export. Please generate a report first.');
        return;
    }

    // 1. Define CSV Headers
    const headers = [
        "Student Name", "Roll Number", "Total Classes", 
        "Attended", "Missed", "Attendance %", "Status"
    ];

    // 2. Convert each student object to a CSV row
    const rows = currentReportData.map(student => {
        const percentage = student.attendancePercentage;
        const status = percentage >= 80 ? 'Excellent' : percentage >= 60 ? 'Average' : 'Poor';
        
        return [
            `"${student.name}"`, // Enclose in quotes to handle potential commas
            student.rollNumber,
            student.totalClasses,
            student.attended,
            student.missed,
            student.attendancePercentage,
            status
        ].join(',');
    });

    // 3. Combine headers and rows
    const csvContent = [headers.join(','), ...rows].join('\n');

    // 4. Create a Blob and trigger the download
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    if (link.download !== undefined) {
        const url = URL.createObjectURL(blob);
        const today = new Date().toISOString().slice(0, 10);
        link.setAttribute("href", url);
        link.setAttribute("download", `attendance_report_${today}.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
}

function printReport() { 
    window.print(); 
}