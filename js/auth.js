/**
 * HERGUARDIAN+ LOCAL AUTH SYSTEM
 * This replaces Firebase for demo/hackathon use.
 */

// 1. Mock Database
const DEFAULT_USERS = [
    { email: 'user1@herguardian.com', password: 'User123', name: 'Ananya Rao', role: 'user', area: 'Bangalore' },
    { email: 'guardian1@herguardian.com', password: 'Guardian123', name: 'Rajesh Rao', role: 'guardian' },
    { email: 'police1@herguardian.com', password: 'Police123', name: 'Officer BLR-001', role: 'police', regionId: 'bangalore_north' }
];

const AUTH_KEY = 'herguardianUser';
const USERS_KEY = 'herguardianUsers';

// Initialize Users if not present
if (!localStorage.getItem(USERS_KEY)) {
    localStorage.setItem(USERS_KEY, JSON.stringify(DEFAULT_USERS));
}

function getUsers() {
    return JSON.parse(localStorage.getItem(USERS_KEY)) || DEFAULT_USERS;
}

// 2. Global Session Observer (Replacement for onAuthStateChanged)
export function checkAuth() {
    const path = window.location.pathname;
    const user = JSON.parse(localStorage.getItem(AUTH_KEY));

    const isProtected = ['user-dashboard.html', 'guardian-dashboard.html', 'police-'].some(page => path.includes(page));
    const isAuthPage = ['login.html', 'register.html'].some(page => path.includes(page));
    const isRoot = path === '/' || path.endsWith('/') || path.includes('index.html');

    if (user) {
        if (isAuthPage || isRoot) {
            redirectByRole(user.role);
        } else if (isProtected) {
            enforceRoleAccess(user.role, path);

            // Reveal UI after validation
            const portal = document.querySelector('.portal-container');
            if (portal) portal.style.display = 'block';
        }
    } else {
        if (isProtected) {
            window.location.replace('login.html');
        }
    }
}

// 3. Auth Functions
export function loginUser(email, password) {
    console.log("📡 Attempting local login...");
    const users = getUsers();
    const trimmedEmail = email.trim();
    const user = users.find(u => u.email === trimmedEmail && u.password === password);

    if (user) {
        // Create session
        const sessionUser = { ...user };
        delete sessionUser.password; // Security best practice
        localStorage.setItem(AUTH_KEY, JSON.stringify(sessionUser));
        console.log("✅ Login successful:", sessionUser.role);
        redirectByRole(sessionUser.role);
        return true;
    } else {
        throw new Error("Invalid email or password.");
    }
}

export function registerUser(email, password, profileData) {
    console.log("📡 Creating local account...");
    const users = getUsers();
    const trimmedEmail = email.trim();

    if (users.find(u => u.email === trimmedEmail)) {
        throw new Error("Email already registered.");
    }

    const newUser = { ...profileData, email: trimmedEmail, password, id: 'USER-' + Date.now() };
    users.push(newUser);
    localStorage.setItem(USERS_KEY, JSON.stringify(users));

    // Auto login
    const sessionUser = { ...newUser };
    delete sessionUser.password;
    localStorage.setItem(AUTH_KEY, JSON.stringify(sessionUser));

    redirectByRole(newUser.role);
}

export function logoutUser() {
    console.log("🚪 Local logout.");
    localStorage.removeItem(AUTH_KEY);
    window.location.replace('login.html');
}

export function getCurrentUser() {
    return JSON.parse(localStorage.getItem(AUTH_KEY));
}

// 4. Helpers
function redirectByRole(role) {
    const targets = { user: 'user-dashboard.html', guardian: 'guardian-dashboard.html', police: 'police-overview.html' };
    window.location.replace(targets[role] || 'login.html');
}

function enforceRoleAccess(role, path) {
    const mismatch = (path.includes('user-dashboard.html') && role !== 'user') ||
        (path.includes('guardian-dashboard.html') && role !== 'guardian') ||
        (path.includes('police-') && role !== 'police');

    if (mismatch) {
        alert("🛡️ ACCESS DENIED");
        logoutUser();
    }
}

export function getFriendlyErrorMessage(error) {
    return error.message || "An authentication error occurred.";
}

// Auto-run check on load if not imported as module in some cases
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkAuth);
} else {
    checkAuth();
}
