import 'bootstrap/dist/css/bootstrap.min.css';   
import * as bootstrap from 'bootstrap';
import { escapeHtml } from './utils.js';

const WS_SERVER_URL = "ws://localhost:5000";
let socket = new WebSocket("");

// -------- ON DOCUMENT READY --------

document.addEventListener("DOMContentLoaded", () => {
        
    // -------- GRAB ELEMENTS --------

    const connIdSpan = document.querySelector("#connIdSpan");
    const connStateDiv = document.querySelector("#connStateDiv");
    const inpServerUrl = document.querySelector("#inpServerUrl");
    const btnConnectSocket = document.querySelector("#btnConnectSocket");
    const btnCloseSocket = document.querySelector("#btnCloseSocket");
    const btnSendMessage = document.querySelector("#btnSendMessage");
    const inpReceipient = document.querySelector("#inpReceipient");
    const inpMessage = document.querySelector("#inpMessage");
    const tableCommBody = document.querySelector("#tableComm tbody");

    // -------- INIT --------

    inpServerUrl.setAttribute("value", WS_SERVER_URL);

    // -------- FUNCTIONS --------

    function disableElements() {
        [inpMessage, inpReceipient, btnSendMessage, btnConnectSocket, btnCloseSocket].forEach(element => element.setAttribute("disabled", true));
    }

    function enableElements() {
        [inpMessage, inpReceipient, btnSendMessage, btnConnectSocket, btnCloseSocket].forEach(element => element.setAttribute("disabled", false));
    }

    function updateState() {
        [btnConnectSocket].forEach(element => element.setAttribute("disabled", true));

        if (!socket) {
            disableElements();
            return;
        }
        
        switch (socket.readyState) {
            case WebSocket.CONNECTING:
                connStateDiv.textContent = "Connecting...";
                break;
            case WebSocket.OPEN:
                connStateDiv.textContent = "Open";
                enableElements();
                break;
            case WebSocket.CLOSING:
                connStateDiv.textContent = "Closing...";
                disableElements();
                break;
            case WebSocket.CLOSED:
                connStateDiv.textContent = "Closed";
                connIdSpan.textContent = "N/A";
                disableElements();
                [btnConnectSocket].forEach(element => element.setAttribute("disabled", true));
                break;
        }
    }

    // -------- EVENTS HANDLERS --------

    socket.onopen = function(event) {
        updateState();
        tableCommBody.insertAdjacentHTML("beforeend", `
            <tr>
                <td colspan="3">Connection Opened</td>
            </tr>    
        `);
    }

    socket.onclose = function(closeEvent) {
        updateState();
        tableCommBody.insertAdjacentHTML("beforeend", `
            <tr>
                <td colspan="3">
                    Connection Closed. Code: ${closeEvent.code}. Reason: ${closeEvent.reason.length > 0  ? closeEvent.reason : "N/A"}
                </td>
            </tr>    
        `);
    }

    socket.onmessage = function(messageEvent) {
        tableCommBody.insertAdjacentHTML("beforeend", `
            <tr>
                <td>Server</td>
                <td>Client</td>
                <td>${escapeHtml(messageEvent.data)}</td>
            </tr>    
        `);
    }

    socket.onerror = function(event) {
        updateState();
    }

    btnConnectSocket.addEventListener("click", function(e) {
        connStateDiv.textContent = "Attempting to connect....";
        socket = new WebSocket(WS_SERVER_URL);
    });

    btnCloseSocket.addEventListener("click", function(e) {

    });

    socketForm.addEventListener("submit", function(e) {

    });
});