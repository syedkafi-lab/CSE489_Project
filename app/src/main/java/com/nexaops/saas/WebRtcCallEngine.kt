package com.nexaops.saas

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RendererCommon
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import java.net.URLEncoder
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

enum class CallConnectionState {
    IDLE,
    CONNECTING,
    WAITING_FOR_PEER,
    NEGOTIATING,
    CONNECTED,
    OFFLINE_LOCAL,
    DISCONNECTED,
    ERROR
}

data class LiveCallState(
    val connectionState: CallConnectionState = CallConnectionState.IDLE,
    val participantCount: Int = 1,
    val remotePeerName: String? = null,
    val remotePeerRole: String? = null,
    val rttMs: Int? = null,
    val iceState: String = "NEW",
    val hasLocalVideo: Boolean = false,
    val hasRemoteVideo: Boolean = false,
    val statusDetail: String = "Initializing…"
)

/**
 * Real two-peer WebRTC + OkHttp WebSocket signaling engine backed by `io.getstream:stream-webrtc-android`.
 * Connects to `/ws/signaling/{roomId}?token={token}` with the allowlisted CSWSH `Origin` header,
 * exchanges SDP offers/answers, ICE candidates, and real-time in-call chat, and manages local/remote
 * audio & video tracks with lifecycle-safe cleanup on a dedicated single-thread executor.
 */
class WebRtcCallEngine(
    context: Context,
    private val onIncomingChat: (sender: String, message: String) -> Unit,
    private val onSystemEvent: (message: String) -> Unit,
    private val onEvicted: (reason: String) -> Unit = {}
) {
    private val appContext = context.applicationContext
    private val executor = Executors.newSingleThreadScheduledExecutor { r ->
        Thread(r, "nexaops-webrtc").apply { isDaemon = true }
    }
    private val released = AtomicBoolean(false)

    private val _state = MutableStateFlow(LiveCallState())
    val state: StateFlow<LiveCallState> = _state.asStateFlow()

    private val _localVideoTrack = MutableStateFlow<VideoTrack?>(null)
    val localVideoTrack: StateFlow<VideoTrack?> = _localVideoTrack.asStateFlow()

    private val _remoteVideoTrack = MutableStateFlow<VideoTrack?>(null)
    val remoteVideoTrack: StateFlow<VideoTrack?> = _remoteVideoTrack.asStateFlow()

    private val _eglContext = MutableStateFlow<EglBase.Context?>(null)
    val eglContextFlow: StateFlow<EglBase.Context?> = _eglContext.asStateFlow()

    private var eglBase: EglBase? = null
    private var factory: PeerConnectionFactory? = null
    private var peerConnection: PeerConnection? = null
    private var videoCapturer: CameraVideoCapturer? = null
    private var surfaceTextureHelper: SurfaceTextureHelper? = null
    private var videoSource: VideoSource? = null
    private var audioSource: AudioSource? = null
    private var audioTrack: AudioTrack? = null
    private var localTrack: VideoTrack? = null

    private val wsClient = OkHttpClient.Builder()
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS) // Keep WebSocket open indefinitely
        .build()
    private var webSocket: WebSocket? = null
    private var heartbeatTask: ScheduledFuture<*>? = null
    private var lastPingAtMs: Long = 0L

    private var localPeerId: String? = null
    private var remotePeerId: String? = null
    private var remoteDescriptionSet = false
    private val pendingIceCandidates = mutableListOf<IceCandidate>()
    private var offerSent = false

    private var audioManager: AudioManager? = null
    private var previousAudioMode: Int = AudioManager.MODE_NORMAL
    private var previousSpeakerOn: Boolean = false
    private var audioConfigured = false

    private fun runOnExecutor(block: () -> Unit) {
        if (released.get() || executor.isShutdown) return
        runCatching {
            executor.execute {
                if (!released.get()) {
                    runCatching(block).onFailure { err ->
                        Log.w(TAG, "WebRTC executor task error: ${err.message}")
                    }
                }
            }
        }
    }

    fun connect(
        httpBaseUrl: String,
        roomId: String,
        token: String,
        hasCameraPerm: Boolean,
        hasMicPerm: Boolean,
        useFrontCamera: Boolean = true,
        videoEnabled: Boolean = true,
        micEnabled: Boolean = true
    ) {
        runOnExecutor {
            _state.value = _state.value.copy(
                connectionState = CallConnectionState.CONNECTING,
                statusDetail = "Connecting to signaling server…"
            )

            initAudioRouting()
            initWebRtcMedia(hasCameraPerm, hasMicPerm, useFrontCamera, videoEnabled, micEnabled)
            createPeerConnection()
            openSignalingSocket(httpBaseUrl, roomId, token)
        }
    }

    fun setMicEnabled(enabled: Boolean) {
        runOnExecutor { audioTrack?.setEnabled(enabled) }
    }

    fun setVideoEnabled(enabled: Boolean) {
        runOnExecutor {
            localTrack?.setEnabled(enabled)
            if (enabled) {
                videoCapturer?.startCapture(640, 480, 24)
            } else {
                videoCapturer?.stopCapture()
            }
            _state.value = _state.value.copy(hasLocalVideo = enabled && localTrack != null)
        }
    }

    fun switchCamera() {
        runOnExecutor { videoCapturer?.switchCamera(null) }
    }

    fun sendChat(message: String): Boolean {
        val trimmed = message.trim()
        if (trimmed.isEmpty() || released.get()) return false
        val ws = webSocket ?: return false
        val frame = JSONObject()
            .put("type", "chat")
            .put("payload", trimmed)
            .toString()
        return ws.send(frame)
    }

    fun release() {
        if (!released.compareAndSet(false, true)) return
        // Detach flows immediately so Compose SurfaceViewRenderers drop sinks before native dispose
        _remoteVideoTrack.value = null
        _localVideoTrack.value = null
        _eglContext.value = null
        runCatching { heartbeatTask?.cancel(true) }
        heartbeatTask = null
        runCatching { webSocket?.close(1000, "Call ended") }
        webSocket = null

        runCatching {
            executor.execute {
                pendingIceCandidates.clear()

                // Close/dispose PeerConnection before disposing local tracks, factory, and EGL context
                runCatching { peerConnection?.close() }
                runCatching { peerConnection?.dispose() }
                peerConnection = null

                runCatching { videoCapturer?.stopCapture() }
                runCatching { videoCapturer?.dispose() }
                videoCapturer = null

                runCatching { localTrack?.dispose() }
                localTrack = null
                runCatching { videoSource?.dispose() }
                videoSource = null
                runCatching { surfaceTextureHelper?.dispose() }
                surfaceTextureHelper = null

                runCatching { audioTrack?.dispose() }
                audioTrack = null
                runCatching { audioSource?.dispose() }
                audioSource = null

                runCatching { factory?.dispose() }
                factory = null

                runCatching { eglBase?.release() }
                eglBase = null

                restoreAudioRouting()
                runCatching { wsClient.dispatcher.executorService.shutdown() }
                _state.value = _state.value.copy(
                    connectionState = CallConnectionState.DISCONNECTED,
                    hasLocalVideo = false,
                    hasRemoteVideo = false,
                    statusDetail = "Call ended"
                )
                runCatching { executor.shutdown() }
            }
        }
    }

    private fun initAudioRouting() {
        runCatching {
            val am = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
            audioManager = am
            previousAudioMode = am.mode
            @Suppress("DEPRECATION")
            previousSpeakerOn = am.isSpeakerphoneOn
            am.mode = AudioManager.MODE_IN_COMMUNICATION
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val speaker = am.availableCommunicationDevices.firstOrNull {
                    it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                }
                if (speaker != null) am.setCommunicationDevice(speaker)
            } else {
                @Suppress("DEPRECATION")
                am.isSpeakerphoneOn = true
            }
            audioConfigured = true
        }.onFailure {
            Log.w(TAG, "Audio routing setup skipped: ${it.message}")
        }
    }

    private fun restoreAudioRouting() {
        if (!audioConfigured) return
        runCatching {
            val am = audioManager ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                am.clearCommunicationDevice()
            } else {
                @Suppress("DEPRECATION")
                am.isSpeakerphoneOn = previousSpeakerOn
            }
            am.mode = previousAudioMode
        }
        audioConfigured = false
    }

    private fun initWebRtcMedia(
        hasCameraPerm: Boolean,
        hasMicPerm: Boolean,
        useFrontCamera: Boolean,
        videoEnabled: Boolean,
        micEnabled: Boolean
    ) {
        runCatching {
            if (factoryInitialized.compareAndSet(false, true)) {
                PeerConnectionFactory.initialize(
                    PeerConnectionFactory.InitializationOptions.builder(appContext)
                        .setEnableInternalTracer(false)
                        .createInitializationOptions()
                )
            }
            val egl = EglBase.create()
            eglBase = egl
            _eglContext.value = egl.eglBaseContext

            val encoderFactory = DefaultVideoEncoderFactory(egl.eglBaseContext, true, true)
            val decoderFactory = DefaultVideoDecoderFactory(egl.eglBaseContext)
            val pcf = PeerConnectionFactory.builder()
                .setVideoEncoderFactory(encoderFactory)
                .setVideoDecoderFactory(decoderFactory)
                .createPeerConnectionFactory()
            factory = pcf

            if (hasMicPerm) {
                val audioConstraints = MediaConstraints().apply {
                    mandatory.add(MediaConstraints.KeyValuePair("googEchoCancellation", "true"))
                    mandatory.add(MediaConstraints.KeyValuePair("googNoiseSuppression", "true"))
                    mandatory.add(MediaConstraints.KeyValuePair("googAutoGainControl", "true"))
                }
                val aSrc = pcf.createAudioSource(audioConstraints)
                val aTrk = pcf.createAudioTrack("nexaops-audio", aSrc).apply {
                    setEnabled(micEnabled)
                }
                audioSource = aSrc
                audioTrack = aTrk
            }

            if (hasCameraPerm) {
                val capturer = createCameraCapturer(useFrontCamera)
                if (capturer != null) {
                    val helper = SurfaceTextureHelper.create("NexaOpsCaptureThread", egl.eglBaseContext)
                    val vSrc = pcf.createVideoSource(capturer.isScreencast)
                    capturer.initialize(helper, appContext, vSrc.capturerObserver)
                    val vTrk = pcf.createVideoTrack("nexaops-video", vSrc).apply {
                        setEnabled(videoEnabled)
                    }
                    if (videoEnabled) {
                        runCatching { capturer.startCapture(640, 480, 24) }
                    }
                    videoCapturer = capturer
                    surfaceTextureHelper = helper
                    videoSource = vSrc
                    localTrack = vTrk
                    _localVideoTrack.value = vTrk
                    _state.value = _state.value.copy(hasLocalVideo = videoEnabled)
                }
            }
        }.onFailure { err ->
            Log.e(TAG, "WebRTC media init failed: ${err.message}", err)
            onSystemEvent("Media init warning: ${err.message ?: "unavailable"}")
        }
    }

    private fun createCameraCapturer(preferFront: Boolean): CameraVideoCapturer? {
        val enumerator = Camera2Enumerator(appContext)
        val devices = enumerator.deviceNames
        val primary = devices.firstOrNull { if (preferFront) enumerator.isFrontFacing(it) else enumerator.isBackFacing(it) }
        val fallback = devices.firstOrNull { it != primary }
        return (primary?.let { enumerator.createCapturer(it, null) })
            ?: (fallback?.let { enumerator.createCapturer(it, null) })
    }

    private fun createPeerConnection() {
        val pcf = factory ?: return
        runCatching {
            val iceServers = listOf(
                PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer(),
                PeerConnection.IceServer.builder("stun:stun1.l.google.com:19302").createIceServer()
            )
            val rtcConfig = PeerConnection.RTCConfiguration(iceServers).apply {
                sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
                continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
            }
            val pc = pcf.createPeerConnection(rtcConfig, object : PeerConnection.Observer {
                override fun onIceCandidate(candidate: IceCandidate) {
                    runOnExecutor {
                        val payload = JSONObject()
                            .put("sdpMid", candidate.sdpMid)
                            .put("sdpMLineIndex", candidate.sdpMLineIndex)
                            .put("sdp", candidate.sdp)
                            .toString()
                        sendSignal("ice-candidate", payload)
                    }
                }

                override fun onIceConnectionChange(newState: PeerConnection.IceConnectionState) {
                    runOnExecutor {
                        Log.i(TAG, "ICE state -> $newState")
                        val mapped = when (newState) {
                            PeerConnection.IceConnectionState.CONNECTED,
                            PeerConnection.IceConnectionState.COMPLETED -> CallConnectionState.CONNECTED
                            PeerConnection.IceConnectionState.CHECKING -> CallConnectionState.NEGOTIATING
                            PeerConnection.IceConnectionState.FAILED -> CallConnectionState.ERROR
                            PeerConnection.IceConnectionState.DISCONNECTED,
                            PeerConnection.IceConnectionState.CLOSED -> {
                                if (_state.value.participantCount >= 2) CallConnectionState.NEGOTIATING
                                else CallConnectionState.WAITING_FOR_PEER
                            }
                            else -> _state.value.connectionState
                        }
                        val detail = when (newState) {
                            PeerConnection.IceConnectionState.CONNECTED,
                            PeerConnection.IceConnectionState.COMPLETED ->
                                "DTLS-SRTP Connected (${_state.value.remotePeerName ?: "Peer"})"
                            PeerConnection.IceConnectionState.CHECKING -> "Establishing peer media (ICE)…"
                            PeerConnection.IceConnectionState.FAILED -> "ICE failed — signaling & chat active"
                            else -> _state.value.statusDetail
                        }
                        _state.value = _state.value.copy(
                            connectionState = mapped,
                            iceState = newState.name,
                            statusDetail = detail
                        )
                    }
                }

                override fun onAddTrack(receiver: RtpReceiver, mediaStreams: Array<out MediaStream>) {
                    val track = receiver.track()
                    if (track is VideoTrack) {
                        runOnExecutor {
                            Log.i(TAG, "Remote video track attached: ${track.id()}")
                            track.setEnabled(true)
                            _remoteVideoTrack.value = track
                            _state.value = _state.value.copy(
                                hasRemoteVideo = true,
                                connectionState = CallConnectionState.CONNECTED
                            )
                        }
                    }
                }

                override fun onSignalingChange(newState: PeerConnection.SignalingState) = Unit
                override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
                override fun onIceGatheringChange(newState: PeerConnection.IceGatheringState) = Unit
                override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>) = Unit
                override fun onAddStream(stream: MediaStream) {
                    val firstVideo = stream.videoTracks.firstOrNull() ?: return
                    runOnExecutor {
                        if (_remoteVideoTrack.value != null) return@runOnExecutor
                        firstVideo.setEnabled(true)
                        _remoteVideoTrack.value = firstVideo
                        _state.value = _state.value.copy(hasRemoteVideo = true)
                    }
                }
                override fun onRemoveStream(stream: MediaStream) = Unit
                override fun onDataChannel(dataChannel: DataChannel) = Unit
                override fun onRenegotiationNeeded() = Unit
            })
            audioTrack?.let { pc?.addTrack(it, listOf("nexaops-stream")) }
            localTrack?.let { pc?.addTrack(it, listOf("nexaops-stream")) }
            peerConnection = pc
        }.onFailure { err ->
            Log.e(TAG, "PeerConnection creation failed: ${err.message}", err)
        }
    }

    private fun openSignalingSocket(httpBaseUrl: String, roomId: String, token: String) {
        val wsBase = httpBaseUrl
            .trimEnd('/')
            .replaceFirst("https://", "wss://")
            .replaceFirst("http://", "ws://")
        val encodedToken = URLEncoder.encode(token, "UTF-8")
        val url = "$wsBase/ws/signaling/$roomId?token=$encodedToken"
        val req = Request.Builder()
            .url(url)
            .header("Origin", SIGNALING_ORIGIN)
            .build()

        webSocket = wsClient.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                runOnExecutor {
                    Log.i(TAG, "WebSocket opened for room=$roomId")
                    startHeartbeat()
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                runOnExecutor { handleSignalingMessage(text) }
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                runOnExecutor {
                    webSocket.close(code, reason)
                    if (code == 4001) {
                        onSystemEvent("Session ended: $reason")
                        onEvicted(reason.ifBlank { "Interview session revoked." })
                    }
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                runOnExecutor {
                    heartbeatTask?.cancel(true)
                    _state.value = _state.value.copy(
                        connectionState = if (code == 4001) CallConnectionState.ERROR else CallConnectionState.DISCONNECTED,
                        statusDetail = if (code == 4001) "Revoked: $reason" else "Signaling closed ($code)"
                    )
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                runOnExecutor {
                    heartbeatTask?.cancel(true)
                    val httpCode = response?.code
                    Log.w(TAG, "WebSocket failure (http=$httpCode): ${t.message}")
                    if (httpCode != null) {
                        _state.value = _state.value.copy(
                            connectionState = CallConnectionState.ERROR,
                            statusDetail = "Signaling rejected (HTTP $httpCode)"
                        )
                        onSystemEvent("Signaling rejected (HTTP $httpCode: ${response.message}).")
                    } else {
                        _state.value = _state.value.copy(
                            connectionState = CallConnectionState.OFFLINE_LOCAL,
                            statusDetail = "Local Preview (Backend unreachable)"
                        )
                    }
                }
            }
        })
    }

    private fun startHeartbeat() {
        heartbeatTask?.cancel(true)
        if (released.get() || executor.isShutdown) return
        heartbeatTask = runCatching {
            executor.scheduleWithFixedDelay({
                if (released.get()) return@scheduleWithFixedDelay
                lastPingAtMs = SystemClock.elapsedRealtime()
                sendSignal("ping", "")
            }, 0, 10, TimeUnit.SECONDS)
        }.getOrNull()
    }

    private fun handleSignalingMessage(raw: String) {
        val json = runCatching { JSONObject(raw) }.getOrNull() ?: return
        when (json.optString("type")) {
            "joined" -> {
                val myId = json.optString("peerId")
                val count = json.optInt("participantCount", 1)
                localPeerId = myId
                val peers = json.optJSONArray("peers")
                var existingName: String? = null
                var existingRole: String? = null
                if (peers != null && peers.length() > 0) {
                    val first = peers.optJSONObject(0)
                    if (first != null) {
                        remotePeerId = first.optString("peerId")
                        existingName = first.optString("displayName").ifBlank { null }
                        existingRole = first.optString("role").ifBlank { null }
                    }
                }
                _state.value = _state.value.copy(
                    connectionState = if (count >= 2) CallConnectionState.NEGOTIATING else CallConnectionState.WAITING_FOR_PEER,
                    participantCount = count,
                    remotePeerName = existingName,
                    remotePeerRole = existingRole,
                    statusDetail = if (count >= 2) "Negotiating with ${existingName ?: "peer"}…" else "Waiting for remote peer to join…"
                )
                onSystemEvent("Connected to signaling room (${json.optString("roomId")}). $count participant(s) online.")
                maybeStartOffer()
            }

            "peer-joined" -> {
                val pid = json.optString("peerId")
                val name = json.optString("displayName").ifBlank { "Participant" }
                val role = json.optString("role").ifBlank { null }
                val count = json.optInt("participantCount", 2)
                remotePeerId = pid
                offerSent = false
                _state.value = _state.value.copy(
                    connectionState = CallConnectionState.NEGOTIATING,
                    participantCount = count,
                    remotePeerName = name,
                    remotePeerRole = role,
                    statusDetail = "$name joined — negotiating media…"
                )
                onSystemEvent("$name joined the room.")
                maybeStartOffer()
            }

            "peer-left" -> {
                val name = json.optString("displayName").ifBlank { "Participant" }
                val count = json.optInt("participantCount", 1)
                if (json.optString("peerId") == remotePeerId) {
                    remotePeerId = null
                    offerSent = false
                    remoteDescriptionSet = false
                    pendingIceCandidates.clear()
                    _remoteVideoTrack.value = null
                    val oldPc = peerConnection
                    peerConnection = null
                    runCatching { oldPc?.close() }
                    if (oldPc != null && !released.get() && !executor.isShutdown) {
                        runCatching {
                            executor.schedule({ runCatching { oldPc.dispose() } }, 350, TimeUnit.MILLISECONDS)
                        }
                    }
                    createPeerConnection()
                }
                _state.value = _state.value.copy(
                    connectionState = if (count >= 2) CallConnectionState.NEGOTIATING else CallConnectionState.WAITING_FOR_PEER,
                    participantCount = count,
                    remotePeerName = null,
                    remotePeerRole = null,
                    hasRemoteVideo = false,
                    statusDetail = "$name left — waiting for peer…"
                )
                onSystemEvent("$name left the room.")
            }

            "offer" -> {
                val sdp = json.optString("payload")
                val fromId = json.optString("fromPeerId").ifBlank { null }
                val fromName = json.optString("fromDisplayName").ifBlank { null }
                if (fromId != null) remotePeerId = fromId
                if (fromName != null) {
                    _state.value = _state.value.copy(remotePeerName = fromName)
                }
                handleRemoteOffer(sdp)
            }

            "answer" -> {
                val sdp = json.optString("payload")
                handleRemoteAnswer(sdp)
            }

            "ice-candidate" -> {
                val payload = runCatching { JSONObject(json.optString("payload")) }.getOrNull() ?: return
                val candidate = IceCandidate(
                    payload.optString("sdpMid"),
                    payload.optInt("sdpMLineIndex"),
                    payload.optString("sdp")
                )
                if (remoteDescriptionSet) {
                    peerConnection?.addIceCandidate(candidate)
                } else {
                    pendingIceCandidates.add(candidate)
                }
            }

            "chat" -> {
                val sender = json.optString("fromDisplayName").ifBlank {
                    if (json.optString("fromRole") == "GUEST_CANDIDATE") "Guest" else "Interviewer"
                }
                val body = json.optString("payload")
                if (body.isNotBlank()) {
                    onIncomingChat(sender, body)
                }
            }

            "pong" -> {
                if (lastPingAtMs > 0L) {
                    val rtt = (SystemClock.elapsedRealtime() - lastPingAtMs).toInt().coerceAtLeast(1)
                    _state.value = _state.value.copy(rttMs = rtt)
                }
            }

            "error" -> {
                val err = json.optString("error", "UNKNOWN")
                Log.w(TAG, "Signaling error frame: $err")
            }
        }
    }

    private fun maybeStartOffer() {
        val myId = localPeerId ?: return
        val otherId = remotePeerId ?: return
        if (offerSent || myId <= otherId) return
        val pc = peerConnection ?: return
        offerSent = true
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "true"))
        }
        pc.createOffer(object : SimpleSdpObserver("createOffer") {
            override fun onCreateSuccess(desc: SessionDescription) {
                runOnExecutor {
                    pc.setLocalDescription(object : SimpleSdpObserver("setLocalOffer") {
                        override fun onSetSuccess() {
                            runOnExecutor {
                                sendSignal("offer", desc.description)
                                Log.i(TAG, "Sent SDP offer (${desc.description.length} bytes)")
                            }
                        }
                    }, desc)
                }
            }
        }, constraints)
    }

    private fun handleRemoteOffer(sdp: String) {
        val pc = peerConnection ?: return
        val desc = SessionDescription(SessionDescription.Type.OFFER, sdp)
        pc.setRemoteDescription(object : SimpleSdpObserver("setRemoteOffer") {
            override fun onSetSuccess() {
                runOnExecutor {
                    remoteDescriptionSet = true
                    flushPendingIceCandidates()
                    val constraints = MediaConstraints().apply {
                        mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
                        mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "true"))
                    }
                    pc.createAnswer(object : SimpleSdpObserver("createAnswer") {
                        override fun onCreateSuccess(desc: SessionDescription) {
                            runOnExecutor {
                                pc.setLocalDescription(object : SimpleSdpObserver("setLocalAnswer") {
                                    override fun onSetSuccess() {
                                        runOnExecutor {
                                            sendSignal("answer", desc.description)
                                            Log.i(TAG, "Sent SDP answer (${desc.description.length} bytes)")
                                        }
                                    }
                                }, desc)
                            }
                        }
                    }, constraints)
                }
            }
        }, desc)
    }

    private fun handleRemoteAnswer(sdp: String) {
        val pc = peerConnection ?: return
        val desc = SessionDescription(SessionDescription.Type.ANSWER, sdp)
        pc.setRemoteDescription(object : SimpleSdpObserver("setRemoteAnswer") {
            override fun onSetSuccess() {
                runOnExecutor {
                    remoteDescriptionSet = true
                    flushPendingIceCandidates()
                    Log.i(TAG, "Applied remote SDP answer")
                }
            }
        }, desc)
    }

    private fun flushPendingIceCandidates() {
        val pc = peerConnection ?: return
        for (c in pendingIceCandidates) {
            pc.addIceCandidate(c)
        }
        pendingIceCandidates.clear()
    }

    private fun sendSignal(type: String, payload: String) {
        val ws = webSocket ?: return
        val msg = if (type == "ping") {
            """{"type":"ping"}"""
        } else {
            JSONObject().put("type", type).put("payload", payload).toString()
        }
        ws.send(msg)
    }

    private open class SimpleSdpObserver(private val label: String) : SdpObserver {
        override fun onCreateSuccess(desc: SessionDescription) = Unit
        override fun onSetSuccess() = Unit
        override fun onCreateFailure(error: String?) {
            Log.w(TAG, "$label create failure: $error")
        }
        override fun onSetFailure(error: String?) {
            Log.w(TAG, "$label set failure: $error")
        }
    }

    companion object {
        private const val TAG = "NexaOpsWebRTC"
        private const val SIGNALING_ORIGIN = "https://nexaops.ai"
        private val factoryInitialized = AtomicBoolean(false)
    }
}

/**
 * Lifecycle-safe Jetpack Compose wrapper around WebRTC [SurfaceViewRenderer].
 * Set [isOverlay] = true for the local corner preview tile so it composites above the remote video surface.
 */
@Composable
fun WebRtcVideoSurface(
    videoTrack: VideoTrack?,
    eglContext: EglBase.Context?,
    modifier: Modifier = Modifier,
    mirror: Boolean = false,
    isOverlay: Boolean = false
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val renderer = remember(context, eglContext, isOverlay) {
        SurfaceViewRenderer(context).apply {
            setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
            setEnableHardwareScaler(true)
            setZOrderMediaOverlay(isOverlay)
            setMirror(mirror)
            if (eglContext != null) {
                runCatching { init(eglContext, null) }
            }
        }
    }

    DisposableEffect(renderer, videoTrack) {
        runCatching { videoTrack?.addSink(renderer) }
        onDispose {
            runCatching { videoTrack?.removeSink(renderer) }
        }
    }

    DisposableEffect(renderer) {
        onDispose {
            runCatching { renderer.release() }
        }
    }

    AndroidView(
        factory = { renderer },
        update = { it.setMirror(mirror) },
        modifier = modifier
    )
}
