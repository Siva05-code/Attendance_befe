// js/teacher-class.js

let currentStudents = [];
let originalAttendance = {}; 
let attendanceRecordId = null;

document.addEventListener('DOMContentLoaded', function() {
    if (!requireAuth()) return;
    
    const user = getCurrentUser();
    if (user.role !== 'teacher') {
        window.location.href = '../student/dashboard.html';
        return;
    }
    
    initializePage();
    setupEventListeners();
    
    // Auto-load data if subject is in URL (from dashboard link)
    const urlParams = new URLSearchParams(window.location.search);
    const subject = urlParams.get('subject');
    if (subject) {
        document.getElementById('subjectSelect').value = subject;
        fetchAndPopulatePeriods();
    }
});

function initializePage() {
    const user = getCurrentUser();
    document.getElementById('userWelcome').textContent = `Welcome, ${user.name}`;
    
    const subjectSelect = document.getElementById('subjectSelect');
    user.subjects.forEach(subject => {
        const option = document.createElement('option');
        option.value = subject;
        option.textContent = subject;
        subjectSelect.appendChild(option);
    });
    
    const dateInput = document.getElementById('dateSelect');
    const today = new Date();
    dateInput.valueAsDate = today;
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    dateInput.setAttribute('max', `${yyyy}-${mm}-${dd}`);
}

function setupEventListeners() {
    document.getElementById('subjectSelect').addEventListener('change', fetchAndPopulatePeriods);
    document.getElementById('dateSelect').addEventListener('change', fetchAndPopulatePeriods);
    document.getElementById('searchStudent').addEventListener('input', filterStudents);
    document.getElementById('statusFilter').addEventListener('change', filterStudents);
    document.getElementById('studentsTableBody').addEventListener('change', updateSummaryStats);
}

async function fetchAndPopulatePeriods() {
    const subject = document.getElementById('subjectSelect').value;
    const date = document.getElementById('dateSelect').value;
    const periodContainer = document.getElementById('periodSelectContainer');
    const periodSelect = document.getElementById('periodSelect');

    resetClassView();

    if (!subject || !date) {
        periodContainer.classList.add('hidden');
        return;
    }

    try {
        const response = await fetch(`${API_URL}/attendance/periods-for-day?subject=${subject}&date=${date}`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });
        if (!response.ok) throw new Error('Could not fetch periods.');

        const data = await response.json();
        periodSelect.innerHTML = '<option value="">Select a period</option>';

        if (data.periods && data.periods.length > 0) {
            data.periods.forEach(period => {
                const option = document.createElement('option');
                option.value = period;
                option.textContent = `Period ${period}`;
                periodSelect.appendChild(option);
            });
            periodContainer.classList.remove('hidden');
        } else {
            periodContainer.classList.add('hidden');
            const emptyState = document.getElementById('emptyState');
            emptyState.classList.remove('hidden');
            emptyState.innerHTML = `
                <div class="bg-gray-100 text-gray-600 rounded-lg p-6 text-center my-4">
                    <h3 class="font-medium text-gray-800">No attendance records found for this subject on this date.</h3>
                </div>
            `;
        }
    } catch (error) {
        console.error('Error fetching periods:', error);
        periodContainer.classList.add('hidden');
    }
}

async function loadClassData() {
    const subject = document.getElementById('subjectSelect').value;
    const date = document.getElementById('dateSelect').value;
    const period = document.getElementById('periodSelect').value;

    if (!subject || !date || !period) {
        alert('Please select a subject, date, and period.');
        return;
    }
    
    document.getElementById('studentsTable').classList.add('hidden');
    document.getElementById('attendanceDetails').classList.add('hidden');
    
    try {
        const studentsResponse = await fetch(`${API_URL}/class/${subject}/student-details`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });
        if (!studentsResponse.ok) throw new Error('Could not fetch student list.');
        currentStudents = await studentsResponse.json();

        const attendanceResponse = await fetch(`${API_URL}/attendance/details?subject=${subject}&date=${date}&period=${period}`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });
        if (!attendanceResponse.ok) throw new Error('Could not load attendance data for this period.');
        
        const attendanceData = await attendanceResponse.json();
        attendanceRecordId = attendanceData.id;

        originalAttendance = {};
        attendanceData.present.forEach(roll => originalAttendance[roll] = 'present');
        
        document.getElementById('detailsSubject').textContent = subject;
        document.getElementById('detailsPeriod').textContent = period;
        
        const displayDate = new Date(date);
        displayDate.setMinutes(displayDate.getMinutes() + displayDate.getTimezoneOffset());
        const dd = String(displayDate.getDate()).padStart(2, '0');
        const mm = String(displayDate.getMonth() + 1).padStart(2, '0');
        const yyyy = displayDate.getFullYear();
        document.getElementById('detailsDate').textContent = `${dd}/${mm}/${yyyy}`;

        loadAuthenticatedImage('originalImage', `${API_URL}${attendanceData.originalImageUrl}`);
        loadAuthenticatedImage('processedImage', `${API_URL}${attendanceData.processedImageUrl}`);
        
        displayStudents(); 
        
        document.getElementById('attendanceDetails').classList.remove('hidden');
        document.getElementById('studentsTable').classList.remove('hidden');
        document.getElementById('emptyState').classList.add('hidden');
        updateSummaryStats();

    } catch (error) {
        console.error('Failed to load class data:', error);
        alert(error.message);
    }
}

async function loadAuthenticatedImage(imgElementId, imageUrl) {
    try {
        const response = await fetch(imageUrl, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });

        if (!response.ok) {
            throw new Error(`Failed to load image: ${response.statusText}`);
        }

        const imageBlob = await response.blob();
        const imageObjectURL = URL.createObjectURL(imageBlob);
        
        const imgElement = document.getElementById(imgElementId);
        imgElement.src = imageObjectURL;

    } catch (error) {
        console.error(`Error loading image for ${imgElementId}:`, error);
    }
}

function resetClassView() {
    document.getElementById('studentsTable').classList.add('hidden');
    document.getElementById('attendanceDetails').classList.add('hidden');
    document.getElementById('emptyState').classList.add('hidden');
    
    document.getElementById('studentsTableBody').innerHTML = '';
    currentStudents = [];
    originalAttendance = {};
    attendanceRecordId = null;

    document.getElementById('originalImage').src = 'https://placehold.co/600x400/e2e8f0/cbd5e0?text=Original+Image';
    document.getElementById('processedImage').src = 'https://placehold.co/600x400/e2e8f0/cbd5e0?text=Processed+Image';

    document.getElementById('totalStudents').textContent = '-';
    document.getElementById('presentCount').textContent = '-';
    document.getElementById('absentCount').textContent = '-';
    document.getElementById('attendancePercentage').textContent = '-';
}

function displayStudents() {
    const tableBody = document.getElementById('studentsTableBody');
    tableBody.innerHTML = '';
    
    currentStudents.forEach(student => {
        const attendanceStatus = originalAttendance[student.rollNumber] || 'absent';
        const row = document.createElement('tr');
        row.className = 'hover:bg-gray-50';
        row.dataset.rollNumber = student.rollNumber.toLowerCase();
        row.dataset.studentName = student.name.toLowerCase();
        row.innerHTML = `
            <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${student.rollNumber}</td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${student.name}</td>
            <td class="px-6 py-4 whitespace-nowrap">
                <div class="flex items-center space-x-3">
                    <label class="inline-flex items-center">
                        <input type="radio" name="attendance_${student.rollNumber}" value="present" 
                               class="form-radio h-4 w-4 text-primary" 
                               ${attendanceStatus === 'present' ? 'checked' : ''}>
                        <span class="ml-2 text-sm text-green-600 font-medium">Present</span>
                    </label>
                    <label class="inline-flex items-center">
                        <input type="radio" name="attendance_${student.rollNumber}" value="absent" 
                               class="form-radio h-4 w-4 text-red-500" 
                               ${attendanceStatus === 'absent' ? 'checked' : ''}>
                        <span class="ml-2 text-sm text-red-600 font-medium">Absent</span>
                    </label>
                </div>
            </td>
             <td class="px-6 py-4 whitespace-nowrap">
                <input type="text" placeholder="Add note..." class="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-primary focus:border-primary" value="">
            </td>
        `;
        tableBody.appendChild(row);
    });
}

function updateSummaryStats() {
    const total = currentStudents.length;
    let present = 0;
    
    currentStudents.forEach(student => {
        const presentRadio = document.querySelector(`input[name="attendance_${student.rollNumber}"][value="present"]`);
        if (presentRadio?.checked) {
            present++;
        }
    });

    const absent = total - present;
    const percentage = total > 0 ? Math.round((present / total) * 100) : 0;
    
    document.getElementById('totalStudents').textContent = total;
    document.getElementById('presentCount').textContent = present;
    document.getElementById('absentCount').textContent = absent;
    document.getElementById('attendancePercentage').textContent = `${percentage}%`;
}

async function saveChanges() {
    if (!attendanceRecordId) {
        alert("Cannot save changes. No attendance record has been loaded.");
        return;
    }
    const addedToPresent = [], removedFromPresent = [];

    currentStudents.forEach(({ rollNumber }) => {
        const originalStatus = originalAttendance[rollNumber] || 'absent';
        const currentRadio = document.querySelector(`input[name="attendance_${rollNumber}"][value="present"]`);
        const currentStatus = currentRadio?.checked ? 'present' : 'absent';

        if (originalStatus !== currentStatus) {
            if (currentStatus === 'present') addedToPresent.push(rollNumber);
            else removedFromPresent.push(rollNumber);
        }
    });

    if (addedToPresent.length === 0 && removedFromPresent.length === 0) {
        alert("No changes have been made.");
        return;
    }

    try {
        const formData = new FormData();
        formData.append('add_present', addedToPresent.join(','));
        formData.append('remove_present', removedFromPresent.join(','));

        const response = await fetch(`${API_URL}/attendance/${attendanceRecordId}/update`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${getAuthToken()}` },
            body: formData
        });

        if (!response.ok) throw new Error((await response.json()).detail || 'Failed to save changes.');
        
        // Don't reload the data, just show the success message.
        // The view will be reset when the modal is closed.
        showSuccessModal();

    } catch (error) {
        console.error("Error saving changes:", error);
        alert(`Error: ${error.message}`);
    }
}

function closeSuccessModal() {
    document.getElementById('successModal').classList.add('hidden');
    // --- UPDATED: Reset the view to its original state ---
    resetClassView();
    // Re-fetch periods for the selected day in case this was the last one
    fetchAndPopulatePeriods();
}

function markAllPresent() {
    document.querySelectorAll('input[type="radio"][value="present"]').forEach(radio => radio.checked = true);
    updateSummaryStats();
}

function filterStudents() {
    const searchTerm = document.getElementById('searchStudent').value.toLowerCase();
    const statusFilter = document.getElementById('statusFilter').value;
    const rows = document.getElementById('studentsTableBody').children;
    
    Array.from(rows).forEach(row => {
        const rollNumber = row.dataset.rollNumber;
        const name = row.dataset.studentName;
        const presentRadio = row.querySelector('input[value="present"]');
        const currentStatus = presentRadio?.checked ? 'present' : 'absent';
        
        const matchesSearch = rollNumber.includes(searchTerm) || name.includes(searchTerm);
        const matchesStatus = !statusFilter || currentStatus === statusFilter;
        
        row.style.display = matchesSearch && matchesStatus ? '' : 'none';
    });
}

function showSuccessModal() { 
    document.getElementById('successModal').classList.remove('hidden'); 
}



