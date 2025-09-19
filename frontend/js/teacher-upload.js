// js/teacher-upload.js

// Global variables to store the state after upload
let studentListAfterUpload = [];
let currentAttendanceId = null;

document.addEventListener('DOMContentLoaded', function() {
    if (!requireAuth()) return;
    
    const user = getCurrentUser();
    if (user.role !== 'teacher') {
        window.location.href = '../student/dashboard.html';
        return;
    }
    
    initializePage();
    setupFileUpload();
    setupForm();
});

function initializePage() {
    const user = getCurrentUser();
    document.getElementById('userWelcome').textContent = `Welcome, ${user.name}`;
    
    const subjectSelect = document.getElementById('subject');
    user.subjects.forEach(subject => {
        const option = document.createElement('option');
        option.value = subject;
        option.textContent = subject;
        subjectSelect.appendChild(option);
    });
    
    // --- NEW: Date Restriction ---
    const dateInput = document.getElementById('date');
    const today = new Date();
    dateInput.valueAsDate = today;
    // Format date as YYYY-MM-DD for the max attribute
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    dateInput.setAttribute('max', `${yyyy}-${mm}-${dd}`);
}

function setupFileUpload() {
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('classPhoto');
    const filePreview = document.getElementById('filePreview');
    const previewImage = document.getElementById('previewImage');
    const fileName = document.getElementById('fileName');
    
    fileInput.addEventListener('change', handleFileSelect);
    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('border-primary', 'bg-blue-50'); });
    dropZone.addEventListener('dragleave', (e) => { e.preventDefault(); dropZone.classList.remove('border-primary', 'bg-blue-50'); });
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('border-primary', 'bg-blue-50');
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            fileInput.files = files;
            handleFileSelect({ target: { files } });
        }
    });
    
    function handleFileSelect(e) {
        const file = e.target.files[0];
        if (file) {
            if (!file.type.startsWith('image/')) { alert('Please select an image file.'); return; }
            if (file.size > 10 * 1024 * 1024) { alert('File size must be less than 10MB.'); return; }
            
            const reader = new FileReader();
            reader.onload = (e) => {
                previewImage.src = e.target.result;
                fileName.textContent = file.name;
                filePreview.classList.remove('hidden');
            };
            reader.readAsDataURL(file);
        }
    }
}

function setupForm() {
    const uploadForm = document.getElementById('uploadForm');
    uploadForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const formData = new FormData(uploadForm);
        const fileInput = document.getElementById('classPhoto');

        if (!formData.get('subject') || !formData.get('date') || !formData.get('period') || !fileInput.files[0]) {
            alert('Please fill in all fields, including period, and select an image.');
            return;
        }

        formData.append('file', fileInput.files[0]);

        await processAttendance(formData);
    });
}

async function processAttendance(formData) {
    const submitButton = document.querySelector('button[type="submit"]');
    const originalText = submitButton.innerHTML;
    submitButton.innerHTML = `<svg class="animate-spin w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>Processing...`;
    submitButton.disabled = true;

    try {
        const response = await fetch(`${API_URL}/upload`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${getAuthToken()}` },
            body: formData,
        });

        const results = await response.json();

        if (!response.ok) {
            throw new Error(results.detail || 'Failed to process attendance.');
        }

        // Store results globally for later use (saving changes)
        studentListAfterUpload = results.allStudents;
        currentAttendanceId = results.attendanceId;

        displayResults(results);

    } catch (error) {
        console.error("Error processing attendance:", error);
        alert(`Error: ${error.message}`);
    } finally {
        submitButton.innerHTML = originalText;
        submitButton.disabled = false;
    }
}

function displayResults(results) {
    document.getElementById('uploadContainer').classList.add('hidden');
    document.getElementById('resultsSection').classList.remove('hidden');

    document.getElementById('resultSubject').textContent = results.subject;
    
    // --- NEW: Date Formatting to DD/MM/YYYY ---
    const displayDate = new Date(results.date);
    displayDate.setMinutes(displayDate.getMinutes() + displayDate.getTimezoneOffset()); // Adjust for timezone
    const dd = String(displayDate.getDate()).padStart(2, '0');
    const mm = String(displayDate.getMonth() + 1).padStart(2, '0');
    const yyyy = displayDate.getFullYear();
    document.getElementById('resultDate').textContent = `${dd}/${mm}/${yyyy}`;
    
    document.getElementById('resultPeriod').textContent = results.period;

    // Populate summary stats
    document.getElementById('totalFaces').textContent = results.totalStudentsInImage;
    document.getElementById('presentCount').textContent = results.presentCount;
    document.getElementById('absentCount').textContent = results.absentCount;
    document.getElementById('unknownCount').textContent = results.unknownFacesCount;
    
    // --- NEW: Populate Single, Editable Table ---
    const resultsTableBody = document.getElementById('resultsTableBody');
    resultsTableBody.innerHTML = '';

    if (results.allStudents && results.allStudents.length > 0) {
        results.allStudents.forEach(student => {
            const isPresent = student.status === 'Present';
            const statusBadge = isPresent
                ? `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">Present</span>`
                : `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">Absent</span>`;

            const row = document.createElement('tr');
            row.innerHTML = `
                <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${student.rollNumber}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${student.name}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">${statusBadge}</td>
                <td class="px-6 py-4 whitespace-nowrap">
                    <div class="flex items-center space-x-3">
                        <label class="inline-flex items-center">
                            <input type="radio" name="attendance_${student.rollNumber}" value="present" 
                                   class="form-radio h-4 w-4 text-primary" ${isPresent ? 'checked' : ''}>
                            <span class="ml-2 text-sm text-green-600 font-medium">Present</span>
                        </label>
                        <label class="inline-flex items-center">
                            <input type="radio" name="attendance_${student.rollNumber}" value="absent" 
                                   class="form-radio h-4 w-4 text-red-500" ${!isPresent ? 'checked' : ''}>
                            <span class="ml-2 text-sm text-red-600 font-medium">Absent</span>
                        </label>
                    </div>
                </td>
            `;
            resultsTableBody.appendChild(row);
        });
    } else {
        resultsTableBody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-gray-500">No students enrolled in this class.</td></tr>`;
    }
}

// --- NEW: Function to Save Manual Changes ---
async function saveManualChanges() {
    if (!currentAttendanceId || studentListAfterUpload.length === 0) {
        alert("No attendance data available to save.");
        return;
    }

    const addedToPresent = [];
    const removedFromPresent = [];

    studentListAfterUpload.forEach(student => {
        const originalStatus = student.status;
        const currentRadio = document.querySelector(`input[name="attendance_${student.rollNumber}"]:checked`);
        const currentStatus = currentRadio ? currentRadio.value : 'absent'; // Default to absent if nothing is checked

        if (originalStatus.toLowerCase() !== currentStatus) {
            if (currentStatus === 'present') {
                addedToPresent.push(student.rollNumber);
            } else {
                removedFromPresent.push(student.rollNumber);
            }
        }
    });

    if (addedToPresent.length === 0 && removedFromPresent.length === 0) {
        alert("No changes were made.");
        return;
    }

    try {
        const formData = new FormData();
        formData.append('add_present', addedToPresent.join(','));
        formData.append('remove_present', removedFromPresent.join(','));

        const response = await fetch(`${API_URL}/attendance/${currentAttendanceId}/update`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${getAuthToken()}` },
            body: formData
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'Failed to save changes.');
        }

        document.getElementById('successModal').classList.remove('hidden');
    } catch (error) {
        console.error("Error saving manual changes:", error);
        alert(`Error: ${error.message}`);
    }
}
