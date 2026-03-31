import 'bootstrap/dist/css/bootstrap.min.css';   
import * as bootstrap from 'bootstrap';
import { escapeHtml } from './utils.js';
import toast from './toast.js';

const WS_SERVER_URL = "ws://localhost:5000";
let socket = null;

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
        [inpMessage, inpReceipient, btnSendMessage, btnConnectSocket, btnCloseSocket].forEach(element => element.disabled = true);
    }

    function enableElements() {
        [inpMessage, inpReceipient, btnSendMessage, btnConnectSocket, btnCloseSocket].forEach(element => element.removeAttribute("disabled"));
    }

    function updateState() {
        if (!socket) {
            disableElements();
            return;
        }
        
        switch (socket.readyState) {
            case WebSocket.CONNECTING:
                connStateDiv.innerHTML = `
                    <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                    <span role="status">Connecting...</span>
                `;
                disableElements();
                break;
            case WebSocket.OPEN:
                connStateDiv.innerHTML = "Open";
                enableElements();
                btnConnectSocket.disabled = true;
                break;
            case WebSocket.CLOSING:
                connStateDiv.innerHTML = `
                    <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                    <span role="status">Closing...</span>
                `;
                disableElements();
                break;
            case WebSocket.CLOSED:
                connStateDiv.innerHTML = "Closed";
                connIdSpan.textContent = "N/A";
                disableElements();
                btnConnectSocket.removeAttribute("disabled");
                break;
        }
    }

    function setConnIdFromMessage(message)
    {
        const strArray = message.split(" ");
        if (strArray[0] == "ConnID:") {
            connIdSpan.textContent = strArray[1];
        }
    }

    function getJsonPayload() {
        return {
            from: connIdSpan.textContent,
            to: inpReceipient.value ? inpReceipient.value : "Server",
            message: inpMessage.value,
        };
    }

    // -------- EVENTS HANDLERS --------

    btnConnectSocket.addEventListener("click", function(e) {       
        socket = new WebSocket(WS_SERVER_URL);
        updateState();
        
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
            try {
                const { from, to, message } = JSON.parse(messageEvent.data);
                tableCommBody.insertAdjacentHTML("beforeend", `
                    <tr>
                        <td>${from}</td>
                        <td>${connIdSpan.textContent == to ? `(You) ${to}` : to}</td>
                        <td>${escapeHtml(message)}</td>
                    </tr>    
                `);
                setConnIdFromMessage(message);
            }
            catch (error) {
                console.log("Error in socket.onmessage:",error);
                tableCommBody.insertAdjacentHTML("beforeend", `
                    <tr>
                        <td>Server</td>
                        <td>Client</td>
                        <td>${escapeHtml(messageEvent.data)}</td>
                    </tr>    
                `);
            }
        }

        socket.onerror = function(event) {
            toast.error("Failed to connect to websocket server");
            updateState();
        }
    });

    btnCloseSocket.addEventListener("click", function(e) {
        if (!socket || socket.readyState !== WebSocket.OPEN) {
            toast.warning("Socket is not connected");
            return;
        }
        socket.close(1000, "Closing from client");
    });

    socketForm.addEventListener("submit", function(e) {
        e.preventDefault();

        if (!socket || socket.readyState !== WebSocket.OPEN) {
            toast.warning("Socket is not connected");
            return;
        }
        const data = getJsonPayload();
        socket.send(JSON.stringify(data));

        tableCommBody.insertAdjacentHTML("beforeend", `
            <tr>
                <td>Client (You)</td>
                <td>${data.to}</td>
                <td>${escapeHtml(data.message)}</td>
            </tr>    
        `);

        inpMessage.value = "";
    });
});