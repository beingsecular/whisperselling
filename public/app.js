(() => {
  const BACKEND_URL = window.WHISPER_CONFIG.getBackendUrl();
  const ICE_SERVERS = window.WHISPER_CONFIG.ICE_SERVERS;

  const socket = io(BACKEND_URL, {
    transports: ['websocket', 'polling'],
  });

  // DOM Elements
  const $ = (id) => document.getElementById(id);
  const lobbyView = $('lobbyView');
  const chatView = $('chatView');
  const searchingOverlay = $('searchingOverlay');
  const onlineCountEl = $('onlineCount');
  const nicknameInput = $('nicknameInput');
  const roomCodeInput = $('roomCodeInput');
  const createRoomBtn = $('createRoomBtn');
  const joinRoomBtn = $('joinRoomBtn');
  const findRandomBtn = $('findRandomBtn');
  const cancelSearchBtn = $('cancelSearchBtn');

  const leaveChatBtn = $('leaveChatBtn');
  const partnerAvatar = $('partnerAvatar');
  const partnerNameEl = $('partnerName');
  const partnerStatusEl = $('partnerStatus');
  const roomBadge = $('roomBadge');
  const inviteBanner = $('inviteBanner');
  const inviteCodeText = $('inviteCodeText');
  const copyInviteBtn = $('copyInviteBtn');
  const nextRandomBtn = $('nextRandomBtn');

  const messagesList = $('messagesList');
  const typingIndicator = $('typingIndicator');
  const messageInput = $('messageInput');
  const sendMsgBtn = $('sendMsgBtn');
  const imageInput = $('imageInput');
  const viewOnceBtn = $('viewOnceBtn');
  const normalImgBtn = $('normalImgBtn');
  const voiceRecordBtn = $('voiceRecordBtn');
  const recordingBar = $('recordingBar');
  const chatInputBar = $('chatInputBar');
  const recTimerEl = $('recTimer');
  const cancelRecBtn = $('cancelRecBtn');
  const sendRecBtn = $('sendRecBtn');

  const viewOnceModal = $('viewOnceModal');
  const viewOnceImg = $('viewOnceImg');
  const closeViewOnceBtn = $('closeViewOnceBtn');

  const audioCallBtn = $('audioCallBtn');
  const videoCallBtn = $('videoCallBtn');
  const incomingCallModal = $('incomingCallModal');
  const incomingCallTitle = $('incomingCallTitle');
  const incomingCallerName = $('incomingCallerName');
  const acceptCallBtn = $('acceptCallBtn');
  const rejectCallBtn = $('rejectCallBtn');

  const activeCallOverlay = $('activeCallOverlay');
  const remoteVideo = $('remoteVideo');
  const localVideo = $('localVideo');
  const audioCallVisual = $('audioCallVisual');
  const audioCallAvatar = $('audioCallAvatar');
  const audioCallPartner = $('audioCallPartner');
  const callStatusText = $('callStatusText');
  const callTimerEl = $('callTimer');
  const toggleMicBtn = $('toggleMicBtn');
  const toggleCamBtn = $('toggleCamBtn');
  const endCallBtn = $('endCallBtn');

  // App State
  let currentRoomId = null;
  let currentRoomType = null; // 'couple' | 'random'
  let partnerConnected = false;
  let partnerDisplayName = 'Partner';
  let pendingImageMode = 'view-once'; // 'view-once' | 'image'
  let typingTimeout = null;

  // View-Once in-memory store (wiped immediately after viewing)
  const viewOnceStore = new Map();
  let activeViewOnceId = null;

  // Voice Note Recorder State
  let mediaRecorder = null;
  let audioChunks = [];
  let recInterval = null;
  let recSeconds = 0;

  // WebRTC Call State
  let peerConnection = null;
  let localStream = null;
  let currentCallType = null; // 'audio' | 'video'
  let incomingCallType = null;
  let callTimerInterval = null;
  let callSeconds = 0;
  let isMicMuted = false;
  let isCamOff = false;
  let ringtoneInterval = null;

  // ==================== UTILITIES ====================
  let toastTimer = null;
  function showToast(msg) {
    const toast = $('toast');
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 2800);
  }

  function getNickname() {
    return nicknameInput.value.trim() || 'Anonymous';
  }

  function formatTime(ts) {
    return new Date(ts || Date.now()).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function scrollToBottom() {
    messagesList.scrollTop = messagesList.scrollHeight;
  }

  function addSystemMessage(text) {
    const div = document.createElement('div');
    div.className = 'sys-msg';
    div.textContent = text;
    messagesList.appendChild(div);
    scrollToBottom();
  }

  function setPartnerUI(connected, name) {
    partnerConnected = connected;
    audioCallBtn.disabled = !connected;
    videoCallBtn.disabled = !connected;

    if (connected) {
      partnerDisplayName = name || 'Partner';
      partnerNameEl.textContent = partnerDisplayName;
      partnerAvatar.textContent = partnerDisplayName.charAt(0).toUpperCase();
      partnerStatusEl.textContent = 'Online • Connected';
      partnerStatusEl.style.color = '#6ee7b7';
      inviteBanner.classList.add('hidden');
    } else {
      partnerNameEl.textContent =
        currentRoomType === 'couple' ? 'Waiting for partner...' : 'Disconnected';
      partnerAvatar.textContent = 'W';
      partnerStatusEl.textContent =
        currentRoomType === 'couple'
          ? 'Share room code to invite'
          : 'Click Next to find someone new';
      partnerStatusEl.style.color = '#9b9db8';
    }
  }

  function openChatView(roomId, type) {
    currentRoomId = roomId;
    currentRoomType = type;
    messagesList.innerHTML = '';
    viewOnceStore.clear();
    typingIndicator.classList.add('hidden');

    lobbyView.classList.add('hidden');
    searchingOverlay.classList.add('hidden');
    chatView.classList.remove('hidden');

    if (type === 'couple') {
      roomBadge.textContent = `Code: ${roomId}`;
      roomBadge.classList.remove('hidden');
      inviteCodeText.textContent = roomId;
      nextRandomBtn.classList.add('hidden');
    } else {
      roomBadge.classList.add('hidden');
      inviteBanner.classList.add('hidden');
      nextRandomBtn.classList.remove('hidden');
    }
  }

  function returnToLobby() {
    endCall(false);
    cancelRecording();
    currentRoomId = null;
    currentRoomType = null;
    partnerConnected = false;
    chatView.classList.add('hidden');
    searchingOverlay.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    // Clean URL query param if present
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }

  function copyInviteLink() {
    if (!currentRoomId) return;
    const link = `${window.location.origin}/?room=${currentRoomId}`;
    navigator.clipboard
      .writeText(link)
      .then(() => showToast('Invite link copied! Send it to your partner.'))
      .catch(() => showToast(`Room Code: ${currentRoomId}`));
  }

  // ==================== SOCKET EVENTS ====================
  socket.on('connect', () => {
    // Check if URL has ?room=CODE for auto-join
    const params = new URLSearchParams(window.location.search);
    const inviteRoom = params.get('room');
    if (inviteRoom && !currentRoomId) {
      roomCodeInput.value = inviteRoom.toUpperCase();
      showToast(`Joining Couple Room ${inviteRoom.toUpperCase()}...`);
      socket.emit('join-couple-room', {
        roomId: inviteRoom.toUpperCase(),
        name: getNickname(),
      });
    }
  });

  socket.on('online-count', (count) => {
    onlineCountEl.textContent = count;
  });

  socket.on('room-created', ({ roomId, type }) => {
    openChatView(roomId, type);
    inviteBanner.classList.remove('hidden');
    setPartnerUI(false);
    addSystemMessage(`Couple Room ${roomId} created. Waiting for your partner...`);
  });

  socket.on('room-joined', ({ roomId, type, partnerName }) => {
    openChatView(roomId, type);
    setPartnerUI(true, partnerName);
    addSystemMessage(`You joined Couple Room ${roomId} with ${partnerName}.`);
  });

  socket.on('partner-joined', ({ partnerName }) => {
    setPartnerUI(true, partnerName);
    addSystemMessage(`${partnerName} joined the Couple Room!`);
    showToast(`${partnerName} joined!`);
  });

  socket.on('room-error', ({ message }) => {
    showToast(message);
  });

  socket.on('waiting-random', () => {
    searchingOverlay.classList.remove('hidden');
  });

  socket.on('random-matched', ({ roomId, type, partnerName }) => {
    openChatView(roomId, type);
    setPartnerUI(true, partnerName);
    addSystemMessage(`Matched with ${partnerName}! Say hi 👋`);
    showToast(`Connected with ${partnerName}!`);
  });

  socket.on('partner-left', ({ roomType }) => {
    endCall(false);
    setPartnerUI(false);
    typingIndicator.classList.add('hidden');
    if (roomType === 'couple') {
      inviteBanner.classList.remove('hidden');
      addSystemMessage('Your partner left the room. They can rejoin with the same code.');
    } else {
      addSystemMessage('Stranger disconnected. Tap "Next ⏭" to match again.');
    }
  });

  socket.on('chat-message', (msg) => {
    renderMessage(msg, false);
  });

  socket.on('view-once-opened', ({ msgId }) => {
    const card = document.querySelector(`[data-vo-id="${msgId}"]`);
    if (card) {
      card.classList.add('opened');
      card.querySelector('.vo-text strong').textContent = 'Opened';
      card.querySelector('.vo-text small').textContent = 'Photo expired';
    }
  });

  socket.on('typing', ({ isTyping }) => {
    typingIndicator.classList.toggle('hidden', !isTyping);
  });

  // ==================== LOBBY & NAV ACTIONS ====================
  createRoomBtn.addEventListener('click', () => {
    socket.emit('create-couple-room', { name: getNickname() });
  });

  joinRoomBtn.addEventListener('click', () => {
    const code = roomCodeInput.value.trim().toUpperCase();
    if (!code) return showToast('Enter a 6-character room code first.');
    socket.emit('join-couple-room', { roomId: code, name: getNickname() });
  });

  roomCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRoomBtn.click();
  });

  findRandomBtn.addEventListener('click', () => {
    socket.emit('find-random', { name: getNickname() });
  });

  cancelSearchBtn.addEventListener('click', () => {
    socket.emit('cancel-random');
    searchingOverlay.classList.add('hidden');
  });

  leaveChatBtn.addEventListener('click', () => {
    socket.emit('leave-room');
    returnToLobby();
  });

  nextRandomBtn.addEventListener('click', () => {
    endCall(true);
    socket.emit('leave-room');
    socket.emit('find-random', { name: getNickname() });
  });

  copyInviteBtn.addEventListener('click', copyInviteLink);
  roomBadge.addEventListener('click', copyInviteLink);

  // ==================== MESSAGING ====================
  function renderMessage(msg, isMe) {
    const row = document.createElement('div');
    row.className = `msg-row ${isMe ? 'me' : 'them'}`;

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';

    if (msg.type === 'text') {
      bubble.textContent = msg.text;
    } else if (msg.type === 'image') {
      bubble.style.padding = '6px';
      const img = document.createElement('img');
      img.src = msg.media;
      img.className = 'chat-img';
      img.alt = 'Shared photo';
      bubble.appendChild(img);
    } else if (msg.type === 'view-once') {
      bubble.style.padding = '0';
      bubble.style.background = 'transparent';
      bubble.style.border = 'none';

      const card = document.createElement('div');
      card.className = 'view-once-card';
      card.dataset.voId = msg.id;

      if (isMe) {
        card.innerHTML = `
          <div class="vo-icon">1</div>
          <div class="vo-text">
            <strong>View-Once Photo</strong>
            <small>Sent • Waiting to open</small>
          </div>
        `;
      } else {
        viewOnceStore.set(msg.id, msg.media);
        card.innerHTML = `
          <div class="vo-icon">🔥</div>
          <div class="vo-text">
            <strong>View-Once Photo</strong>
            <small>Tap to view once</small>
          </div>
        `;
        card.addEventListener('click', () => openViewOnce(msg.id, card));
      }
      bubble.appendChild(card);
    } else if (msg.type === 'voice') {
      const wrap = document.createElement('div');
      wrap.className = 'voice-bubble';
      const audio = document.createElement('audio');
      audio.controls = true;
      audio.src = msg.media;
      wrap.appendChild(audio);
      if (msg.duration) {
        const dur = document.createElement('small');
        dur.textContent = msg.duration;
        wrap.appendChild(dur);
      }
      bubble.appendChild(wrap);
    }

    const time = document.createElement('span');
    time.className = 'msg-time';
    time.textContent = formatTime(msg.timestamp);

    row.appendChild(bubble);
    row.appendChild(time);
    messagesList.appendChild(row);
    scrollToBottom();
  }

  function sendTextMessage() {
    const text = messageInput.value.trim();
    if (!text) return;
    if (!partnerConnected) return showToast('Wait for your partner to connect first.');

    const msg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'text',
      text,
      timestamp: Date.now(),
    };
    socket.emit('chat-message', msg);
    socket.emit('typing', { isTyping: false });
    renderMessage(msg, true);
    messageInput.value = '';
  }

  sendMsgBtn.addEventListener('click', sendTextMessage);
  messageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendTextMessage();
  });

  messageInput.addEventListener('input', () => {
    if (!partnerConnected) return;
    socket.emit('typing', { isTyping: true });
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => {
      socket.emit('typing', { isTyping: false });
    }, 1200);
  });

  // ==================== ONE-TIME VIEW & NORMAL IMAGES ====================
  viewOnceBtn.addEventListener('click', () => {
    if (!partnerConnected) return showToast('Wait for your partner to connect.');
    pendingImageMode = 'view-once';
    imageInput.value = '';
    imageInput.click();
  });

  normalImgBtn.addEventListener('click', () => {
    if (!partnerConnected) return showToast('Wait for your partner to connect.');
    pendingImageMode = 'image';
    imageInput.value = '';
    imageInput.click();
  });

  function compressImage(file, maxDim = 1280, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  imageInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const dataUrl = await compressImage(file);
      const msg = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: pendingImageMode,
        media: dataUrl,
        timestamp: Date.now(),
      };
      socket.emit('chat-message', msg);
      renderMessage(msg, true);
      if (pendingImageMode === 'view-once') {
        showToast('🔥 View-Once photo sent!');
      }
    } catch {
      showToast('Failed to process image.');
    }
  });

  function openViewOnce(msgId, cardEl) {
    const media = viewOnceStore.get(msgId);
    if (!media) return;
    activeViewOnceId = msgId;
    viewOnceImg.src = media;
    viewOnceModal.classList.remove('hidden');

    // Immediately mark opened & wipe from store once viewed
    viewOnceStore.delete(msgId);
    cardEl.classList.add('opened');
    cardEl.querySelector('.vo-icon').textContent = '👁️';
    cardEl.querySelector('.vo-text strong').textContent = 'Opened';
    cardEl.querySelector('.vo-text small').textContent = 'Photo expired';
    socket.emit('view-once-opened', { msgId });
  }

  function closeViewOnce() {
    viewOnceModal.classList.add('hidden');
    viewOnceImg.src = '';
    activeViewOnceId = null;
  }

  closeViewOnceBtn.addEventListener('click', closeViewOnce);
  viewOnceModal.addEventListener('click', (e) => {
    if (e.target === viewOnceModal) closeViewOnce();
  });

  // ==================== VOICE NOTES ====================
  voiceRecordBtn.addEventListener('click', async () => {
    if (!partnerConnected) return showToast('Wait for your partner to connect.');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';
      mediaRecorder = new MediaRecorder(stream, { mimeType });
      audioChunks = [];
      recSeconds = 0;
      recTimerEl.textContent = '0:00';

      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunks.push(ev.data);
      };

      mediaRecorder.start();
      chatInputBar.classList.add('hidden');
      recordingBar.classList.remove('hidden');

      recInterval = setInterval(() => {
        recSeconds++;
        recTimerEl.textContent = formatDuration(recSeconds);
        if (recSeconds >= 120) sendRecBtn.click(); // 2 min max
      }, 1000);
    } catch {
      showToast('Microphone permission denied.');
    }
  });

  function stopRecStream() {
    clearInterval(recInterval);
    if (mediaRecorder && mediaRecorder.stream) {
      mediaRecorder.stream.getTracks().forEach((t) => t.stop());
    }
    recordingBar.classList.add('hidden');
    chatInputBar.classList.remove('hidden');
  }

  function cancelRecording() {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.onstop = null;
      mediaRecorder.stop();
    }
    stopRecStream();
    audioChunks = [];
  }

  cancelRecBtn.addEventListener('click', cancelRecording);

  sendRecBtn.addEventListener('click', () => {
    if (!mediaRecorder || mediaRecorder.state === 'inactive') return;
    const durationStr = formatDuration(recSeconds);
    mediaRecorder.onstop = () => {
      const blob = new Blob(audioChunks, { type: mediaRecorder.mimeType });
      const reader = new FileReader();
      reader.onloadend = () => {
        const msg = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: 'voice',
          media: reader.result,
          duration: durationStr,
          timestamp: Date.now(),
        };
        socket.emit('chat-message', msg);
        renderMessage(msg, true);
      };
      reader.readAsDataURL(blob);
      stopRecStream();
    };
    mediaRecorder.stop();
  });

  // ==================== WEBRTC VOICE & VIDEO CALLS ====================
  function playRingtone() {
    stopRingtone();
    const beep = () => {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        setTimeout(() => {
          osc.stop();
          ctx.close();
        }, 320);
      } catch {}
    };
    beep();
    ringtoneInterval = setInterval(beep, 1400);
  }

  function stopRingtone() {
    clearInterval(ringtoneInterval);
    ringtoneInterval = null;
  }

  function startCallTimer() {
    clearInterval(callTimerInterval);
    callSeconds = 0;
    callTimerEl.textContent = '00:00';
    callTimerInterval = setInterval(() => {
      callSeconds++;
      const m = String(Math.floor(callSeconds / 60)).padStart(2, '0');
      const s = String(callSeconds % 60).padStart(2, '0');
      callTimerEl.textContent = `${m}:${s}`;
    }, 1000);
  }

  async function initLocalMedia(callType) {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: callType === 'video' ? { facingMode: 'user' } : false,
    });
    localVideo.srcObject = localStream;
    localVideo.classList.toggle('hidden', callType !== 'video');
    audioCallVisual.classList.toggle('hidden', callType === 'video');
    toggleCamBtn.classList.toggle('hidden', callType !== 'video');
    audioCallAvatar.textContent = partnerDisplayName.charAt(0).toUpperCase();
    audioCallPartner.textContent = partnerDisplayName;
  }

  function createPeerConnection() {
    peerConnection = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    localStream.getTracks().forEach((track) => {
      peerConnection.addTrack(track, localStream);
    });

    peerConnection.ontrack = (event) => {
      remoteVideo.srcObject = event.streams[0];
      callStatusText.textContent = 'Connected';
      startCallTimer();
    };

    peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('webrtc-ice-candidate', { candidate: event.candidate });
      }
    };

    peerConnection.onconnectionstatechange = () => {
      if (
        peerConnection &&
        ['disconnected', 'failed', 'closed'].includes(peerConnection.connectionState)
      ) {
        endCall(false);
      }
    };
  }

  async function startOutgoingCall(callType) {
    if (!partnerConnected) return showToast('Connect with a partner first.');
    try {
      currentCallType = callType;
      isMicMuted = false;
      isCamOff = false;
      toggleMicBtn.classList.remove('muted');
      toggleCamBtn.classList.remove('muted');

      await initLocalMedia(callType);
      activeCallOverlay.classList.remove('hidden');
      callStatusText.textContent = 'Calling...';
      callTimerEl.textContent = 'Calling...';

      socket.emit('call-request', { callType });
    } catch {
      showToast('Camera / Microphone permission denied.');
      endCall(false);
    }
  }

  audioCallBtn.addEventListener('click', () => startOutgoingCall('audio'));
  videoCallBtn.addEventListener('click', () => startOutgoingCall('video'));

  socket.on('call-incoming', ({ callType, callerName }) => {
    incomingCallType = callType;
    incomingCallTitle.textContent =
      callType === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call';
    incomingCallerName.textContent = `${callerName || partnerDisplayName} is calling...`;
    incomingCallModal.classList.remove('hidden');
    playRingtone();
  });

  acceptCallBtn.addEventListener('click', async () => {
    stopRingtone();
    incomingCallModal.classList.add('hidden');
    try {
      currentCallType = incomingCallType;
      isMicMuted = false;
      isCamOff = false;
      toggleMicBtn.classList.remove('muted');
      toggleCamBtn.classList.remove('muted');

      await initLocalMedia(currentCallType);
      createPeerConnection();
      activeCallOverlay.classList.remove('hidden');
      callStatusText.textContent = 'Connecting...';
      socket.emit('call-accept', { callType: currentCallType });
    } catch {
      showToast('Permission denied for call.');
      socket.emit('call-reject');
      endCall(false);
    }
  });

  rejectCallBtn.addEventListener('click', () => {
    stopRingtone();
    incomingCallModal.classList.add('hidden');
    socket.emit('call-reject');
  });

  socket.on('call-accepted', async () => {
    createPeerConnection();
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    socket.emit('webrtc-offer', { offer });
  });

  socket.on('call-rejected', () => {
    showToast('Call declined.');
    endCall(false);
  });

  socket.on('call-ended', () => {
    showToast('Call ended.');
    endCall(false);
  });

  socket.on('webrtc-offer', async ({ offer }) => {
    if (!peerConnection) createPeerConnection();
    await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    socket.emit('webrtc-answer', { answer });
  });

  socket.on('webrtc-answer', async ({ answer }) => {
    if (peerConnection) {
      await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
    }
  });

  socket.on('webrtc-ice-candidate', async ({ candidate }) => {
    if (peerConnection && candidate) {
      try {
        await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {}
    }
  });

  toggleMicBtn.addEventListener('click', () => {
    if (!localStream) return;
    isMicMuted = !isMicMuted;
    localStream.getAudioTracks().forEach((t) => (t.enabled = !isMicMuted));
    toggleMicBtn.classList.toggle('muted', isMicMuted);
    toggleMicBtn.textContent = isMicMuted ? '🔇' : '🎙️';
  });

  toggleCamBtn.addEventListener('click', () => {
    if (!localStream) return;
    isCamOff = !isCamOff;
    localStream.getVideoTracks().forEach((t) => (t.enabled = !isCamOff));
    toggleCamBtn.classList.toggle('muted', isCamOff);
    toggleCamBtn.textContent = isCamOff ? '🚫' : '📹';
  });

  function endCall(emitSignal = true) {
    stopRingtone();
    clearInterval(callTimerInterval);
    incomingCallModal.classList.add('hidden');
    activeCallOverlay.classList.add('hidden');

    if (emitSignal) {
      socket.emit('call-end');
    }
    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      localStream = null;
    }
    remoteVideo.srcObject = null;
    localVideo.srcObject = null;
    toggleMicBtn.textContent = '🎙️';
    toggleCamBtn.textContent = '📹';
  }

  endCallBtn.addEventListener('click', () => endCall(true));
})();
