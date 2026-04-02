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
    RoomCreate: 13,
    RoomExists: 14,
    History: 15,
    SetUsername: 16,
    Error: 17,
    Welcome: 18
};

const WS_SERVER_URL = "ws://localhost:5000";
let socket = null;
let currentUser = { ConnectionId: null, Username: null };
let currentRoom = "general";
let currentRoomIsDm = false;
let currentChatPartner = null; // Username of the user we're chatting with in DM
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
    const btnCreateRoom = document.querySelector("#btnCreateRoom");
    const btnLeaveRoom = document.querySelector("#btnLeaveRoom");
    const roomsList = document.querySelector("#roomsList");
    const currentRoomName = document.querySelector("#currentRoomName");
    const roomUserCount = document.querySelector("#roomUserCount");
    const typingIndicator = document.querySelector("#typingIndicator");
    const typingUsersSpan = document.querySelector("#typingUsers");
    const messageForm = document.querySelector("#messageForm");
    const btnBackToGeneral = document.querySelector("#btnBackToGeneral");
    const chatIcon = document.querySelector("#chatIcon");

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
            inpUsername, btnSetUsername, inpRoomName, btnJoinRoom, btnCreateRoom, btnLeaveRoom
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

        usersList.innerHTML = onlineUsers.map(user => {
            const isCurrentUser = user.ConnectionId === currentUser.ConnectionId;
            const isActiveChatPartner = currentChatPartner === user.Username;
            
            let listItemClass = 'list-group-item d-flex justify-content-between align-items-center py-1';
            if (isCurrentUser) {
                listItemClass += ' bg-body-tertiary';
            } else if (isActiveChatPartner) {
                listItemClass += ' bg-primary bg-opacity-10 border-primary';
            }
            
            return `
            <li class="${listItemClass}">
                <span class="small">
                    ${isCurrentUser ? '<i class="bi bi-person-fill text-primary me-1"></i>' : 
                      isActiveChatPartner ? '<i class="bi bi-chat-dots-fill text-primary me-1"></i>' : 
                      '<i class="bi bi-person me-1"></i>'}
                    ${escapeHtml(user.Username)}
                    ${isActiveChatPartner ? '<span class="badge bg-primary ms-1">Chatting</span>' : ''}
                </span>
                ${isCurrentUser ? 
                    '<span class="badge bg-primary">You</span>' :
                    `<button class="btn ${isActiveChatPartner ? 'btn-primary' : 'btn-outline-primary'} btn-sm py-0 px-1" 
                             onclick="window.selectDM('${user.ConnectionId}', '${escapeHtml(user.Username)}')" 
                             title="${isActiveChatPartner ? 'Currently chatting' : 'Start private chat'}">
                        <i class="bi bi-chat-dots"></i>
                    </button>`
                }
            </li>`;
        }).join('');
    }

    function updateRecipientSelect() {
        // In DM chat mode, hide the recipient select since we're always sending to that room
        if (currentRoomIsDm) {
            selectRecipient.innerHTML = `<option value="">DM: ${escapeHtml(currentChatPartner || 'Unknown')}</option>`;
            selectRecipient.disabled = true;
        } else {
            selectRecipient.disabled = false;
            let options = `<option value="">Room: ${escapeHtml(currentRoom)}</option>`;
            onlineUsers.filter(u => u.ConnectionId !== currentUser.ConnectionId).forEach(user => {
                options += `<option value="${user.ConnectionId}">DM: ${escapeHtml(user.Username)}</option>`;
            });
            selectRecipient.innerHTML = options;
        }
    }

    function updateRoomsList(rooms) {
        if (!rooms || rooms.length === 0) {
            roomsList.innerHTML = '<li class="list-group-item text-muted small">No rooms yet. Create one!</li>';
            return;
        }

        roomsList.innerHTML = rooms.map(room => {
            const roomName = room.Name || room.name;
            const userCount = room.UserCount || room.userCount || 0;
            return `
            <li class="list-group-item d-flex justify-content-between align-items-center py-1 ${roomName === currentRoom ? 'active' : ''}" 
                style="cursor: pointer;" onclick="window.switchRoom('${escapeHtml(roomName)}')">
                <span class="small">
                    <i class="bi bi-hash me-1"></i>${escapeHtml(roomName)}
                </span>
                <span class="badge ${roomName === currentRoom ? 'bg-light text-dark' : 'bg-secondary'}">${userCount}</span>
            </li>`;
        }).join('');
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
        const bgClass = isSelf ? 'bg-primary-subtle text-primary-emphasis' : 'bg-secondary-subtle text-secondary-emphasis border';
        const nameClass = isSelf ? 'text-primary' : 'text-muted';

        messagesList.insertAdjacentHTML('beforeend', `
            <div class="d-flex ${alignClass} mb-2" data-message-id="${messageId}">
                <div class="card ${bgClass}" style="max-width: 75%;">
                    <div class="card-body py-2 px-3">
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <small class="${nameClass} fw-bold">${escapeHtml(fromName)}</small>
                            <small class="text-muted ms-2">${time}</small>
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
            case MessageType.RoomCreate:
                handleRoomCreate(data);
                break;
            case MessageType.RoomExists:
                handleRoomExists(data);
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
        const roomName = data.RoomName || data.roomName;
        const isSelf = from === currentUser.ConnectionId;
        
        // Only show messages from the current room
        if (roomName !== currentRoom) {
            // Message is from a different room - could show notification
            const fromUsername = data.FromUsername || data.fromUsername || 'Someone';
            if (!isSelf) {
                toast.info(`New message from ${fromUsername} in another chat`);
            }
            return;
        }
        
        if (!isSelf) {
            addChatMessage(data, false);
            // Send read receipt for messages in DM rooms
            if (currentRoomIsDm) {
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
        const isDm = data.IsDm || data.isDm || false;
        const otherUsername = data.OtherUsername || data.otherUsername;
        
        currentRoom = roomName;
        currentRoomIsDm = isDm;
        
        if (isDm && otherUsername) {
            currentChatPartner = otherUsername;
            currentRoomName.textContent = otherUsername;
            roomUserCount.textContent = 'Private chat';
            btnBackToGeneral.style.display = 'inline-block';
            chatIcon.className = 'bi bi-person-fill me-1';
            btnLeaveRoom.style.display = 'none';
            addSystemMessage(`Started private chat with ${otherUsername}`, 'success');
        } else {
            currentChatPartner = null;
            currentRoomName.textContent = roomName;
            roomUserCount.textContent = `${users.length} users`;
            btnBackToGeneral.style.display = roomName === 'general' ? 'none' : 'inline-block';
            chatIcon.className = 'bi bi-chat-square-text-fill me-1';
            btnLeaveRoom.style.display = 'inline-block';
            if (roomName !== 'general') {
                addSystemMessage(`Joined room: ${roomName}`, 'success');
            }
        }
        
        updateRecipientSelect();
        updateUsersList(); // Update to show who we're chatting with
    }

    function handleRoomLeave(data) {
        const roomName = data.RoomName || data.roomName;
        addSystemMessage(`Left room: ${roomName}`);
        currentRoom = "general";
        currentRoomIsDm = false;
        currentChatPartner = null;
        currentRoomName.textContent = "general";
        btnBackToGeneral.style.display = 'none';
        chatIcon.className = 'bi bi-chat-square-text-fill me-1';
        btnLeaveRoom.style.display = 'inline-block';
        updateRecipientSelect();
        updateUsersList();
    }

    function handleRoomCreate(data) {
        const roomName = data.RoomName || data.roomName;
        const success = data.Success || data.success;
        
        if (success) {
            toast.success(`Room "${roomName}" created successfully!`);
            // Room list will be updated automatically by server
        }
    }

    function handleRoomExists(data) {
        // This is handled in the promise-based check, not used directly
        console.log("Room exists check:", data);
    }

    function handleRoomList(data) {
        const rooms = data.Rooms || data.rooms || [];
        updateRoomsList(rooms);
    }

    function handleHistory(data) {
        const messages = data.Messages || data.messages || [];
        const roomName = data.RoomName || data.roomName;
        
        if (messages.length > 0) {
            // Check if it's a DM room (contains two GUIDs separated by _)
            const isDmRoom = /^[0-9a-f-]+_[0-9a-f-]+$/i.test(roomName);
            if (isDmRoom) {
                addSystemMessage(`Loading ${messages.length} previous message(s)...`);
            } else {
                addSystemMessage(`Loading ${messages.length} message(s) from ${roomName} history...`);
            }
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
        // Clear messages for new chat
        messagesList.innerHTML = '';
        
        // Join/create private room with this user
        sendMessage({
            Type: MessageType.RoomJoin,
            TargetUserId: connectionId
        });
        
        inpMessage.focus();
        // toast.info(`Opening private chat with ${username}`);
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

    // Switch back to general room
    window.switchToGeneral = function() {
        if (currentRoom !== "general") {
            messagesList.innerHTML = '';
            sendMessage({
                Type: MessageType.RoomJoin,
                RoomName: "general"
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

    // Back to general room button
    btnBackToGeneral.addEventListener("click", function() {
        window.switchToGeneral();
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

    // Create room
    btnCreateRoom.addEventListener("click", function() {
        const roomName = inpRoomName.value.trim();
        if (!roomName) {
            toast.warning("Please enter a room name");
            return;
        }
        if (roomName.includes('_')) {
            toast.warning("Room name cannot contain underscores");
            return;
        }
        if (roomName.length > 50) {
            toast.warning("Room name must be 50 characters or less");
            return;
        }
        
        // Send create room request
        sendMessage({
            Type: MessageType.RoomCreate,
            RoomName: roomName
        });
        inpRoomName.value = '';
    });

    // Join room
    btnJoinRoom.addEventListener("click", function() {
        const roomName = inpRoomName.value.trim();
        if (!roomName) {
            toast.warning("Please enter a room name to join");
            return;
        }
        
        messagesList.innerHTML = '';
        sendMessage({
            Type: MessageType.RoomJoin,
            RoomName: roomName
        });
        inpRoomName.value = '';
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