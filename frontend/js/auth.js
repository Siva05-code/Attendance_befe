const API_URL = 'http://127.0.0.1:8000';

async function login(username, password) {
    const response = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });
    if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Login failed');
    }
    const data = await response.json();
    localStorage.setItem('auth-token', data.token);
    localStorage.setItem('user-data', JSON.stringify(data.user));
    return data.user;
}

function redirectToDashboard(role) {
    const target = role === 'student' ? 'student/dashboard.html' : 'teacher/dashboard.html';
    window.location.href = target;
}

function isAuthenticated() {
    return localStorage.getItem('auth-token') && localStorage.getItem('user-data');
}

function getCurrentUser() {
    const userData = localStorage.getItem('user-data');
    return userData ? JSON.parse(userData) : null;
}

function getAuthToken() {
    return localStorage.getItem('auth-token');
}

function requireAuth() {
    if (!isAuthenticated()) {
        window.location.href = '../login.html'; // Works from /student/ or /teacher/
        return false;
    }
    return true;
}

function redirectIfAuthenticated() {
    if (isAuthenticated()) {
        const user = getCurrentUser();
        if (user && user.role) {
            // Prevents redirect loop if already on a dashboard page
            if (!window.location.pathname.includes('/student/') && !window.location.pathname.includes('/teacher/')) {
                redirectToDashboard(user.role);
            }
        }
    }
}

function logout() {
    localStorage.removeItem('auth-token');
    localStorage.removeItem('user-data');
    // This path is relative and works from any dashboard page (e.g., /teacher/class.html)
    window.location.href = '../login.html';
}
