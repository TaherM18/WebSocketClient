import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './style.css';
import * as bootstrap from 'bootstrap';
import { escapeHtml, formatTimestamp, generateMessageId } from './utils.js';
import toast from './toast.js';

// -------- MESSAGE TYPES (matching server) --------
const MessageType = {
    Text: 0,
    Join: 1,
    Leave: 2,
    UserList: 3,
    Typing: 4,
    TypingStop: 5,
    Delivered: 6,
    Read: 7,
    RoomJoin: 8,
    RoomLeave: 9,
    RoomList: 10,
    RoomUsers: 11,
    RoomMessage: 12,
    History: 13,
    SetUsername: 14,
    Error: 15,
    Welcome: 16
};

const WS_SERVER_URL = "ws://localhost:5000";
let socket = null;
let currentUser = { ConnectionId: null, Username: null };
let currentRoom = "general";
let onlineUsers = [];
let typingUsers = new Map();
let typingTimeout = null;

// -------- ON DOCUMENT READY --------
document.addEventListener("DOMContentLoaded", () => {
    
    // -------- GRAB ELEMENTS --------
    const connIdSpan = document.querySelector("#connIdSpan");
    const connStateDiv = document.querySelector("#connStateDiv");
    const inpServerUrl = document.querySelector("#inpServerUrl");
    const btnConnectSocket = document.querySelector("#btnConnectSocket");
    const btnCloseSocket = document.querySelector("#btnCloseSocket");
    const btnSendMessage = document.querySelector("#btnSendMessage");
    const selectRecipient = document.querySelector("#selectRecipient");
    const inpMessage = document.querySelector("#inpMessage");
    const messagesList = document.querySelector("#messagesList");
    const messagesContainer = document.querySelector("#messagesContainer");
    const usersList = document.querySelector("#usersList");
    const onlineCount = document.querySelector("#onlineCount");
    const currentUsername = document.querySelector("#currentUsername");
    const usernameDisplay = document.querySelector("#usernameDisplay");
    const inpUsername = document.querySelector("#inpUsername");
    const btnSetUsername = document.querySelector("#btnSetUsername");
    const inpRoomName = document.querySelector("#inpRoomName");
    const btnJoinRoom = document.querySelector("#btnJoinRoom");
    const btnLeaveRoom = document.querySelector("#btnLeaveRoom");
    const roomsList = document.querySelector("#roomsList");
    const currentRoomName = document.querySelector("#currentRoomName");
    const roomUserCount = document.querySelector("#roomUserCount");
    const typingIndicator = document.querySelector("#typingIndicator");
    const typingUsersSpan = document.querySelector("#typingUsers");
    const messageForm = document.querySelector("#messageForm");

    // Modal elements
    const usernameModal = new bootstrap.Modal(document.getElementById('usernameModal'));
    const inpModalUsername = document.querySelector("#inpModalUsername");
    const usernameModalForm = document.querySelector("#usernameModalForm");

    // -------- INIT --------
    inpServerUrl.setAttribute("value", WS_SERVER_URL);

    // -------- UI FUNCTIONS --------
    function setConnectedState(connected) {
        const connectedElements = [
            inpMessage, selectRecipient, btnSendMessage, btnCloseSocket,
            inpUsername, btnSetUsername, inpRoomName, btnJoinRoom, btnLeaveRoom
        ];
        
        connectedElements.forEach(el => el.disabled = !connected);
        btnConnectSocket.disabled = connected;

        if (connected) {
            connStateDiv.className = "badge bg-success me-2";
            connStateDiv.textContent = "Connected";
        } else {
            connStateDiv.className = "badge bg-secondary me-2";
            connStateDiv.textContent = "Disconnected";
            connIdSpan.textContent = "N/A";
            currentUsername.textContent = "N/A";
            usernameDisplay.textContent = "";
            onlineUsers = [];
            updateUsersList();
            updateRoomsList([]);
        }
    }

    function setConnectingState() {
        connStateDiv.className = "badge bg-warning me-2";
        connStateDiv.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Connecting';
        btnConnectSocket.disabled = true;
    }

    function updateUsersList() {
        onlineCount.textContent = onlineUsers.length;
        
        if (onlineUsers.length === 0) {
            usersList.innerHTML = '<li class="list-group-item text-muted small">No users online</li>';
            return;
        }

        usersList.innerHTML = onlineUsers.map(user => `
            <li class="list-group-item d-flex justify-content-between align-items-center py-1 ${user.ConnectionId === currentUser.ConnectionId ? 'bg-light' : ''}">
                <span class="small">
                    ${user.ConnectionId === currentUser.ConnectionId ? '<i class="bi bi-person-fill text-primary me-1"></i>' : '<i class="bi bi-person me-1"></i>'}
                    ${escapeHtml(user.Username)}
                </span>
                ${user.ConnectionId !== currentUser.ConnectionId ? 
                    `<button class="btn btn-outline-primary btn-sm py-0 px-1" onclick="window.selectDM('${user.ConnectionId}', '${escapeHtml(user.Username)}')" title="Send DM">
                        <i class="bi bi-chat-dots"></i>
                    </button>` : 
                    '<span class="badge bg-primary">You</span>'
                }
            </li>
        `).join('');
    }

    function updateRecipientSelect() {
        let options = `<option value="">Room: ${escapeHtml(currentRoom)}</option>`;
        onlineUsers.filter(u => u.ConnectionId !== currentUser.ConnectionId).forEach(user => {
            options += `<option value="${user.ConnectionId}">DM: ${escapeHtml(user.Username)}</option>`;
        });
        selectRecipient.innerHTML = options;
    }

    function updateRoomsList(rooms) {
        if (!rooms || rooms.length === 0) {
            roomsList.innerHTML = '<li class="list-group-item text-muted small">No rooms available</li>';
            return;
        }

        roomsList.innerHTML = rooms.map(room => `
            <li class="list-group-item d-flex justify-content-between align-items-center py-1 ${room.Name === currentRoom ? 'active' : ''}" 
                style="cursor: pointer;" onclick="window.switchRoom('${escapeHtml(room.Name)}')">
                <span class="small">
                    <i class="bi bi-hash me-1"></i>${escapeHtml(room.Name)}
                </span>
                <span class="badge ${room.Name === currentRoom ? 'bg-light text-dark' : 'bg-secondary'}">${room.UserCount}</span>
            </li>
        `).join('');
    }

    function updateTypingIndicator() {
        const typingList = Array.from(typingUsers.values());
        if (typingList.length === 0) {
            typingIndicator.style.display = 'none';
            return;
        }
        
        typingIndicator.style.display = 'block';
        if (typingList.length === 1) {
            typingUsersSpan.textContent = typingList[0];
        } else if (typingList.length === 2) {
            typingUsersSpan.textContent = `${typingList[0]} and ${typingList[1]}`;
        } else {
            typingUsersSpan.textContent = `${typingList.length} people are`;
        }
    }

    function scrollToBottom() {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    // -------- MESSAGE RENDERING --------
    function addSystemMessage(content, type = 'info') {
        const alertClass = type === 'error' ? 'alert-danger' : type === 'success' ? 'alert-success' : 'alert-info';
        messagesList.insertAdjacentHTML('beforeend', `
            <div class="alert ${alertClass} py-1 px-2 mb-2 small">
                <i class="bi bi-info-circle me-1"></i>${escapeHtml(content)}
            </div>
        `);
        scrollToBottom();
    }

    function addChatMessage(message, isSelf = false) {
        const time = formatTimestamp(message.timestamp || message.Timestamp);
        const fromName = message.fromUsername || message.FromUsername || message.from || message.From || 'Unknown';
        const content = message.content || message.Content || '';
        const messageId = message.messageId || message.MessageId || '';
        const isSystem = fromName === 'System';

        if (isSystem) {
            addSystemMessage(content);
            return;
        }

        const alignClass = isSelf ? 'justify-content-end' : 'justify-content-start';
        const bgClass = isSelf ? 'bg-primary text-white' : 'bg-white border';
        const nameClass = isSelf ? 'text-white-50' : 'text-muted';

        messagesList.insertAdjacentHTML('beforeend', `
            <div class="d-flex ${alignClass} mb-2" data-message-id="${messageId}">
                <div class="card ${bgClass}" style="max-width: 75%;">
                    <div class="card-body py-2 px-3">
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <small class="${nameClass} fw-bold">${escapeHtml(fromName)}</small>
                            <small class="${nameClass} ms-2">${time}</small>
                        </div>
                        <div class="mb-0">${escapeHtml(content)}</div>
                        ${isSelf ? `<div class="text-end"><small class="message-status" data-msg-id="${messageId}"><i class="bi bi-check"></i></small></div>` : ''}
                    </div>
                </div>
            </div>
        `);
        scrollToBottom();
    }

    function updateMessageStatus(messageId, status) {
        const statusEl = document.querySelector(`.message-status[data-msg-id="${messageId}"]`);
        if (statusEl) {
            if (status === 'delivered') {
                statusEl.innerHTML = '<i class="bi bi-check2-all"></i>';
            } else if (status === 'read') {
                statusEl.innerHTML = '<i class="bi bi-check2-all text-info"></i>';
            }
        }
    }

    // -------- WEBSOCKET MESSAGE HANDLING --------
    function handleMessage(data) {
        const type = data.Type ?? data.type;
        
        switch (type) {
            case MessageType.Welcome:
                handleWelcome(data);
                break;
            case MessageType.UserList:
                handleUserList(data);
                break;
            case MessageType.Join:
                handleUserJoin(data);
                break;
            case MessageType.Leave:
                handleUserLeave(data);
                break;
            case MessageType.Text:
                handleTextMessage(data);
                break;
            case MessageType.Typing:
                handleTyping(data);
                break;
            case MessageType.TypingStop:
                handleTypingStop(data);
                break;
            case MessageType.Delivered:
                handleDelivered(data);
                break;
            case MessageType.Read:
                handleRead(data);
                break;
            case MessageType.RoomJoin:
                handleRoomJoin(data);
                break;
            case MessageType.RoomLeave:
                handleRoomLeave(data);
                break;
            case MessageType.RoomList:
                handleRoomList(data);
                break;
            case MessageType.History:
                handleHistory(data);
                break;
            case MessageType.Error:
                handleError(data);
                break;
            default:
                console.log("Unknown message type:", type, data);
        }
    }

    function handleWelcome(data) {
        currentUser.ConnectionId = data.ConnectionId || data.connectionId;
        currentUser.Username = data.Username || data.username;
        connIdSpan.textContent = currentUser.ConnectionId;
        currentUsername.textContent = currentUser.Username;
        usernameDisplay.textContent = currentUser.Username;
        addSystemMessage(`Welcome! You are connected as ${currentUser.Username}`, 'success');
    }

    function handleUserList(data) {
        onlineUsers = data.Users || data.users || [];
        updateUsersList();
        updateRecipientSelect();
    }

    function handleUserJoin(data) {
        const username = data.Username || data.username;
        toast.info(`${username} joined the chat`);
        // Request updated user list
        sendMessage({ Type: MessageType.UserList });
    }

    function handleUserLeave(data) {
        const username = data.Username || data.username;
        const connId = data.ConnectionId || data.connectionId;
        toast.secondary(`${username} left the chat`);
        // Remove from typing users
        typingUsers.delete(connId);
        updateTypingIndicator();
        // Request updated user list
        sendMessage({ Type: MessageType.UserList });
    }

    function handleTextMessage(data) {
        const from = data.From || data.from;
        const isSelf = from === currentUser.ConnectionId;
        
        if (!isSelf) {
            addChatMessage(data, false);
            // Send read receipt for direct messages
            const to = data.To || data.to;
            if (to === currentUser.ConnectionId) {
                sendMessage({
                    Type: MessageType.Read,
                    OriginalMessageId: data.MessageId || data.messageId,
                    To: from
                });
            }
        }

        // Clear typing indicator for this user
        typingUsers.delete(from);
        updateTypingIndicator();
    }

    function handleTyping(data) {
        const from = data.From || data.from;
        const fromUsername = data.FromUsername || data.fromUsername;
        const roomName = data.RoomName || data.roomName;
        
        if (from !== currentUser.ConnectionId && roomName === currentRoom) {
            typingUsers.set(from, fromUsername);
            updateTypingIndicator();
        }
    }

    function handleTypingStop(data) {
        const from = data.From || data.from;
        typingUsers.delete(from);
        updateTypingIndicator();
    }

    function handleDelivered(data) {
        const messageId = data.OriginalMessageId || data.originalMessageId;
        updateMessageStatus(messageId, 'delivered');
    }

    function handleRead(data) {
        const messageId = data.OriginalMessageId || data.originalMessageId;
        updateMessageStatus(messageId, 'read');
    }

    function handleRoomJoin(data) {
        const roomName = data.RoomName || data.roomName;
        const users = data.Users || data.users || [];
        currentRoom = roomName;
        currentRoomName.textContent = roomName;
        roomUserCount.textContent = `${users.length} users`;
        updateRecipientSelect();
        addSystemMessage(`Joined room: ${roomName}`, 'success');
        
        // Request room list to update sidebar
        sendMessage({ Type: MessageType.RoomList });
    }

    function handleRoomLeave(data) {
        const roomName = data.RoomName || data.roomName;
        addSystemMessage(`Left room: ${roomName}`);
        currentRoom = "general";
        currentRoomName.textContent = "general";
        updateRecipientSelect();
        
        // Request room list to update sidebar
        sendMessage({ Type: MessageType.RoomList });
    }

    function handleRoomList(data) {
        const rooms = data.Rooms || data.rooms || [];
        updateRoomsList(rooms);
    }

    function handleHistory(data) {
        const messages = data.Messages || data.messages || [];
        const roomName = data.RoomName || data.roomName;
        
        if (messages.length > 0) {
            addSystemMessage(`Loading ${messages.length} message(s) from ${roomName} history...`);
            messages.forEach(msg => {
                const from = msg.From || msg.from;
                const isSelf = from === currentUser.ConnectionId;
                addChatMessage(msg, isSelf);
            });
        }
    }

    function handleError(data) {
        const error = data.Error || data.error;
        toast.error(error);
        addSystemMessage(error, 'error');
    }

    // -------- SEND FUNCTIONS --------
    function sendMessage(message) {
        if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(message));
        }
    }

    function sendTypingIndicator(isTyping) {
        sendMessage({
            Type: isTyping ? MessageType.Typing : MessageType.TypingStop,
            RoomName: currentRoom
        });
    }

    // -------- GLOBAL FUNCTIONS FOR ONCLICK --------
    window.selectDM = function(connectionId, username) {
        selectRecipient.value = connectionId;
        inpMessage.focus();
        toast.info(`Sending direct message to ${username}`);
    };

    window.switchRoom = function(roomName) {
        if (roomName !== currentRoom) {
            // Clear messages
            messagesList.innerHTML = '';
            
            // Join the new room
            sendMessage({
                Type: MessageType.RoomJoin,
                RoomName: roomName
            });
        }
    };

    // -------- EVENT HANDLERS --------
    btnConnectSocket.addEventListener("click", function() {
        setConnectingState();
        socket = new WebSocket(WS_SERVER_URL);
        
        socket.onopen = function() {
            setConnectedState(true);
            addSystemMessage("Connection established", 'success');
            
            // Request room list
            setTimeout(() => {
                sendMessage({ Type: MessageType.RoomList });
            }, 500);
        };

        socket.onclose = function(closeEvent) {
            setConnectedState(false);
            addSystemMessage(`Connection closed. Code: ${closeEvent.code}. Reason: ${closeEvent.reason || 'N/A'}`, 'error');
            socket = null;
        };

        socket.onmessage = function(messageEvent) {
            try {
                const data = JSON.parse(messageEvent.data);
                console.log("Received:", data);
                handleMessage(data);
            } catch (error) {
                console.error("Error parsing message:", error);
            }
        };

        socket.onerror = function() {
            toast.error("Failed to connect to websocket server");
            setConnectedState(false);
        };
    });

    btnCloseSocket.addEventListener("click", function() {
        if (socket && socket.readyState === WebSocket.OPEN) {
            socket.close(1000, "Closing from client");
        }
    });

    // Set username
    btnSetUsername.addEventListener("click", function() {
        const username = inpUsername.value.trim();
        if (username) {
            sendMessage({
                Type: MessageType.SetUsername,
                Username: username
            });
            inpUsername.value = '';
        }
    });

    inpUsername.addEventListener("keypress", function(e) {
        if (e.key === 'Enter') {
            btnSetUsername.click();
        }
    });

    // Join room
    btnJoinRoom.addEventListener("click", function() {
        const roomName = inpRoomName.value.trim();
        if (roomName) {
            messagesList.innerHTML = '';
            sendMessage({
                Type: MessageType.RoomJoin,
                RoomName: roomName
            });
            inpRoomName.value = '';
        }
    });

    inpRoomName.addEventListener("keypress", function(e) {
        if (e.key === 'Enter') {
            btnJoinRoom.click();
        }
    });

    // Leave room
    btnLeaveRoom.addEventListener("click", function() {
        if (currentRoom !== 'general') {
            sendMessage({
                Type: MessageType.RoomLeave,
                RoomName: currentRoom
            });
            messagesList.innerHTML = '';
        } else {
            toast.warning("You cannot leave the general room");
        }
    });

    // Typing indicator
    let isTyping = false;
    inpMessage.addEventListener("input", function() {
        if (!isTyping && inpMessage.value.length > 0) {
            isTyping = true;
            sendTypingIndicator(true);
        }

        // Reset typing timeout
        clearTimeout(typingTimeout);
        typingTimeout = setTimeout(() => {
            if (isTyping) {
                isTyping = false;
                sendTypingIndicator(false);
            }
        }, 2000);
    });

    // Send message
    messageForm.addEventListener("submit", function(e) {
        e.preventDefault();

        if (!socket || socket.readyState !== WebSocket.OPEN) {
            toast.warning("Socket is not connected");
            return;
        }

        const content = inpMessage.value.trim();
        if (!content) return;

        const recipient = selectRecipient.value;
        const messageId = generateMessageId();

        const message = {
            Type: MessageType.Text,
            Content: content,
            RoomName: currentRoom,
            MessageId: messageId
        };

        if (recipient) {
            message.To = recipient;
        }

        sendMessage(message);

        // Add to UI
        addChatMessage({
            messageId: messageId,
            fromUsername: currentUser.Username,
            content: content,
            timestamp: new Date().toISOString()
        }, true);

        // Clear input and typing state
        inpMessage.value = '';
        if (isTyping) {
            isTyping = false;
            sendTypingIndicator(false);
        }
        clearTimeout(typingTimeout);
    });

    // Modal form submit
    usernameModalForm.addEventListener("submit", function(e) {
        e.preventDefault();
        const username = inpModalUsername.value.trim();
        if (username) {
            sendMessage({
                Type: MessageType.SetUsername,
                Username: username
            });
            usernameModal.hide();
            inpModalUsername.value = '';
        }
    });
});