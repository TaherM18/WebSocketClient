import { Toast } from "bootstrap";

const toast = (function() {
    const TOAST_DURATION = 4000; // 4 seconds
    let toastContainer = null;
    // Create an audio object with the sound file path
    const notificationSound = new Audio('/notification-sound-effect.mp3');
    const mistakeSound = new Audio('/mistake-sound-effect.mp3');
    const correctSound = new Audio('/correct-sound-effect.mp3');
    // Preload the sound to reduce delay
    notificationSound.preload = 'auto';
    mistakeSound.preload = 'auto';
    correctSound.preload = 'auto';

    // Initialize toast container if it doesn't exist
    function initContainer() {
        if (!toastContainer) {
            toastContainer = document.createElement('div');
            toastContainer.className = 'toast-container position-fixed bottom-0 end-0 p-3';
            toastContainer.style.zIndex = '9999';
            document.body.appendChild(toastContainer);
        }
    }

    // Create and show a toast
    function showToast(type, title, message) {
        initContainer();

        const toastId = `toast-${Date.now()}`;
        const textBgClass = `text-bg-${type}`;

        const toastHTML = `
            <div id="${toastId}" class="toast align-items-center ${textBgClass} border-0" role="alert" aria-live="assertive" aria-atomic="true">
                <div class="d-flex">    
                    <div class="toast-body">
                        ${message}
                    </div>
                    <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
                </div>
            </div>
        `;

        toastContainer.insertAdjacentHTML('beforeend', toastHTML);

        const toastElement = document.getElementById(toastId);
        const bsToast = new Toast(toastElement, {
            autohide: true,
            delay: TOAST_DURATION
        });

        bsToast.show();

        // Remove element from DOM after it's hidden
        toastElement.addEventListener('hidden.bs.toast', () => {
            toastElement.remove();
        });
    }

    return {
        primary: function(message, title = 'Info') {
            showToast('primary', title, message);
            notificationSound.play();
        },
        success: function(message, title = 'Success') {
            showToast('success', title, message);
            correctSound.play();
        },
        warning: function(message, title = 'Warning') {
            showToast('warning', title, message);
            mistakeSound.play();
        },
        secondary: function(message, title = 'Secondary') {
            showToast('secondary', title, message);
            notificationSound.play();
        },
        info: function(message, title = 'Information') {
            showToast('info', title, message);
            notificationSound.play();
        },
        error: function(message, title = 'Error') {
            showToast('danger', title, message);
            mistakeSound.play();
        }
    }
})();

export default toast;