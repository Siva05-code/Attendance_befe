document.addEventListener('DOMContentLoaded', function() {
    if (!requireAuth()) return;
    
    const user = getCurrentUser();
    if (user.role !== 'teacher') {
        window.location.href = '../student/dashboard.html';
        return;
    }
    
    document.getElementById('userWelcome').textContent = `Welcome, ${user.name}`;
    
    // Get subject from URL
    const urlParams = new URLSearchParams(window.location.search);
    const subject = urlParams.get('subject');

    if (subject) {
        document.getElementById('rosterTitle').textContent = `Roster for ${subject}`;
        loadRoster(subject);
    } else {
        alert('No subject specified.');
        window.location.href = 'dashboard.html';
    }
});

async function loadRoster(subject) {
    const tableBody = document.getElementById('rosterTableBody');
    tableBody.innerHTML = `<tr><td colspan="2" class="text-center py-4">Loading...</td></tr>`;

    try {
        const response = await fetch(`${API_URL}/class/${subject}/student-details`, {
            headers: { 'Authorization': `Bearer ${getAuthToken()}` }
        });

        if (!response.ok) {
            throw new Error('Failed to fetch student roster.');
        }

        const students = await response.json();
        tableBody.innerHTML = ''; // Clear loading state

        if (students.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="2" class="text-center py-4 text-gray-500">No students are enrolled in this subject.</td></tr>`;
            return;
        }

        students.forEach(student => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${student.rollNumber}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-800">${student.name}</td>
            `;
            tableBody.appendChild(row);
        });

    } catch (error) {
        console.error('Error loading roster:', error);
        tableBody.innerHTML = `<tr><td colspan="2" class="text-center py-4 text-red-500">Could not load the roster. Please try again later.</td></tr>`;
    }
}
