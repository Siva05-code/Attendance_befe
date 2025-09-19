// js/login.js
document.addEventListener('DOMContentLoaded', function() {
    redirectIfAuthenticated();

    const loginForm = document.getElementById('loginForm');
    const errorMessage = document.getElementById('errorMessage');

    loginForm.addEventListener('submit', async function(e) {
        e.preventDefault();

        const username = document.getElementById('rollNumber').value.trim();
        const password = document.getElementById('password').value.trim();

        hideError();

        if (!username || !password) {
            showError('Please fill in all fields');
            return;
        }

        try {
            const user = await login(username, password);

            if (user && user.role) {
                redirectToDashboard(user.role);
            } else {
                throw new Error('Invalid user role returned from server.');
            }
        } catch (error) {
            showError(error.message);
        }
    });

    function showError(msg) {
        errorMessage.textContent = msg;
        errorMessage.classList.remove('hidden');
    }

    function hideError() {
        errorMessage.classList.add('hidden');
    }
});