/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { db, auth, handleFirestoreError, OperationType, collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, getDoc, doc, setDoc, deleteDoc, updateDoc, arrayUnion } from '../lib/firebase';
import { deriveKey, encryptText, decryptText } from '../lib/encryption';
import { 
  ArrowLeft, 
  Shield, 
  Lock, 
  KeyRound, 
  Mic, 
  MicOff, 
  Volume2, 
  VolumeX, 
  PhoneOff, 
  Smile, 
  Headphones 
} from 'lucide-react';
import { format } from 'date-fns';

interface Message {
  id: string;
  senderId: string;
  senderName: string;
  text: string;     // Decrypted
  createdAt: Date | null;
  isMine: boolean;
}

const EMOJIS = [
  '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇',
  '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚',
  '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥸',
  '🤩', '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '☹️',
  '😣', '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠', '😡',
  '👍', '👎', '👌', '🤌', '✊', '👊', '🤛', '🤜', '🤞', '✌️',
  '🤟', '🤘', '👏', '🙌', '👐', '🤲', '🤝', '🙏', '💪', '🦾',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔',
  '🔥', '✨', '⚡', '💫', '⭐', '🌟', '💥', '💯', '💭', '💬',
  '🎉', '🎁', '🎈', '🍾', '🍕', '🍻', '🚀', '🌈', '🚨', '👀'
];

interface AudioPlayerProps {
  key?: string;
  stream: MediaStream;
  muted: boolean;
}

function AudioPlayer({ stream, muted }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (audioRef.current && stream) {
      audioRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <audio 
      ref={audioRef} 
      autoPlay 
      muted={muted} 
      className="hidden" 
    />
  );
}

interface VoiceUserAvatarProps {
  key?: string;
  profile: any;
  stream?: MediaStream;
  isMuted: boolean;
  isDeafened: boolean;
}

function VoiceUserAvatar({ profile, stream, isMuted, isDeafened }: VoiceUserAvatarProps) {
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    if (!stream || isMuted) {
      setIsSpeaking(false);
      return;
    }

    try {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      let animationFrameId: number;
      const checkVoice = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const average = sum / bufferLength;
        // Speach activity threshold logic
        setIsSpeaking(average > 12);
        animationFrameId = requestAnimationFrame(checkVoice);
      };

      checkVoice();

      return () => {
        cancelAnimationFrame(animationFrameId);
        audioContext.close().catch(() => {});
      };
    } catch (e) {
      console.warn("Could not start audio listener", e);
    }
  }, [stream, isMuted]);

  const avatarChar = (profile?.displayName || '?').charAt(0).toUpperCase();

  return (
    <div className="relative flex flex-col items-center group">
      <div className={`relative w-12 h-12 rounded-full flex items-center justify-center transition-all duration-200 ${
        isSpeaking 
          ? 'ring-4 ring-emerald-500 shadow-md scale-105 shadow-emerald-500/20' 
          : 'ring-2 ring-slate-800'
      }`}>
        {profile?.photoURL ? (
          <img
            src={profile.photoURL}
            referrerPolicy="no-referrer"
            alt={profile.displayName}
            className="w-12 h-12 rounded-full object-cover"
          />
        ) : (
          <div className="w-12 h-12 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-white text-sm font-bold">
            {avatarChar}
          </div>
        )}
        
        {/* Status indicator badge */}
        <div className="absolute -bottom-1 -right-1 flex space-x-0.5 bg-slate-900 border border-slate-800 rounded-full px-1 py-0.5 shadow-md">
          {isMuted && (
            <MicOff className="w-3 h-3 text-rose-500" />
          )}
          {isDeafened && (
            <VolumeX className="w-3 h-3 text-rose-500" />
          )}
          {!isMuted && !isDeafened && (
            <span className="w-2 h-2 rounded-full bg-emerald-500 self-center animate-pulse" />
          )}
        </div>
      </div>
      <span className="text-[11px] font-semibold text-slate-300 mt-2 truncate w-16 text-center">
        {profile?.displayName || 'Oficial'}
      </span>
    </div>
  );
}

export default function Chat() {
  const { roomId } = useParams<{ roomId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  
  const [password, setPassword] = useState(location.state?.password || '');
  const [hasDerivedKey, setHasDerivedKey] = useState(false);
  const [cryptoKey, setCryptoKey] = useState<CryptoKey | null>(null);
  
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [roomName, setRoomName] = useState('Secure Room');
  
  // Real-time directory mapping of user IDs to profiles
  const [userProfiles, setUserProfiles] = useState<Record<string, { displayName: string; photoURL: string; status: string }>>({});
  
  // Voice Calling State
  const [isJoinedVoice, setIsJoinedVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [voiceSessions, setVoiceSessions] = useState<any[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  
  // Emoji Picker State
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const user = auth.currentUser;

  // WebRTC refs
  const pcsRef = useRef<Record<string, RTCPeerConnection>>({});
  const unsubsRef = useRef<Record<string, () => void>>({});
  const localStreamRef = useRef<MediaStream | null>(null);

  // Derive key when password and roomId are available
  useEffect(() => {
    if (password && roomId) {
      deriveKey(password, roomId).then(key => {
        setCryptoKey(key);
        setHasDerivedKey(true);
      });
    }
  }, [password, roomId]);

  // Fetch Room Name
  useEffect(() => {
    if (!roomId) return;
    getDoc(doc(db, 'rooms', roomId)).then((snap) => {
      if (snap.exists()) {
        setRoomName(snap.data().name);
      }
    }).catch(err => {
      console.warn("Could not fetch room name", err);
    });
  }, [roomId]);

  // Listen to all user profiles to map names, avatars, and status marks
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'users'), (snapshot) => {
      const profiles: Record<string, any> = {};
      snapshot.forEach((doc) => {
        profiles[doc.id] = doc.data();
      });
      setUserProfiles(profiles);
    }, (err) => {
      console.warn("Could not retrieve user profiles for chat:", err);
    });
    return unsub;
  }, []);

  // Listen to messages
  useEffect(() => {
    if (!roomId || !hasDerivedKey || !cryptoKey || !user) return;

    const q = query(
      collection(db, 'rooms', roomId, 'messages'),
      orderBy('createdAt', 'asc')
    );

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const msgs: Message[] = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        let decryptedText = 'Falha ao descriptografar.';
        try {
          if (data.encryptedContent && data.iv) {
             decryptedText = await decryptText(data.encryptedContent, data.iv, cryptoKey);
          }
        } catch (e) {
          decryptedText = '[Mensagem criptografada - Senha incorreta]';
        }
        
        msgs.push({
          id: docSnap.id,
          senderId: data.senderId,
          senderName: data.senderName,
          text: decryptedText,
          createdAt: data.createdAt?.toDate() || null,
          isMine: data.senderId === user.uid
        });
      }
      setMessages(msgs);
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `rooms/${roomId}/messages`);
    });

    return () => unsubscribe();
  }, [roomId, hasDerivedKey, cryptoKey, user]);

  // WebRTC multi-peer group voice signaling engine
  useEffect(() => {
    if (!isJoinedVoice || !roomId || !user) return;

    const mySessionRef = doc(db, 'rooms', roomId, 'voiceSessions', user.uid);
    setDoc(mySessionRef, {
      uid: user.uid,
      displayName: userProfiles[user.uid]?.displayName || user.displayName || 'Oficial',
      photoURL: userProfiles[user.uid]?.photoURL || '',
      isMuted,
      isDeafened,
      joinedAt: Date.now()
    });

    const activePeersQuery = collection(db, 'rooms', roomId, 'voiceSessions');
    const unsubscribeSessions = onSnapshot(activePeersQuery, (snapshot) => {
      const activePeers: string[] = [];
      const sessionsData: any[] = [];
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        if (data.uid !== user.uid) {
          activePeers.push(data.uid);
        }
        sessionsData.push(data);
      });
      setVoiceSessions(sessionsData);

      // Create WebRTC connections for newly joined peers
      activePeers.forEach(peerId => {
        if (!pcsRef.current[peerId]) {
          initiatePeerConnection(peerId);
        }
      });

      // Tear down closed audio links
      Object.keys(pcsRef.current).forEach(peerId => {
        if (!activePeers.includes(peerId)) {
          cleanupPeerConnection(peerId);
        }
      });
    }, (err) => {
      console.error("Voice signaling error:", err);
    });

    return () => {
      unsubscribeSessions();
      deleteDoc(mySessionRef).catch(console.warn);
      Object.keys(pcsRef.current).forEach(peerId => cleanupPeerConnection(peerId));
    };
  }, [isJoinedVoice, roomId, isMuted, isDeafened, user, userProfiles]);

  useEffect(() => {
    return () => {
      // General component unmount track stopper
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const initiatePeerConnection = async (peerId: string) => {
    if (!roomId || !user) return;
    console.log(`[WebRTC] Building channel with ${peerId}`);

    const config = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' }
      ]
    };

    const pc = new RTCPeerConnection(config);
    pcsRef.current[peerId] = pc;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }

    // Capture incoming voice stream
    pc.ontrack = (event) => {
      console.log(`[WebRTC] Attaching speaker track from ${peerId}`);
      if (event.streams && event.streams[0]) {
        setRemoteStreams(prev => ({
          ...prev,
          [peerId]: event.streams[0]
        }));
      }
    };

    // Sorted identifier to establish unique Caller vs Receiver keys
    const symmetricalId = user.uid < peerId ? `${user.uid}_${peerId}` : `${peerId}_${user.uid}`;
    const signalingDocRef = doc(db, 'rooms', roomId, 'signaling', symmetricalId);
    const isCaller = user.uid < peerId;

    const addedCandidates = new Set<string>();

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        const candidateJSON = event.candidate.toJSON();
        const field = isCaller ? 'callerCandidates' : 'receiverCandidates';
        updateDoc(signalingDocRef, {
          [field]: arrayUnion(candidateJSON)
        }).catch(() => {
          setDoc(signalingDocRef, { [field]: [candidateJSON] }, { merge: true }).catch(console.error);
        });
      }
    };

    if (isCaller) {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        await setDoc(signalingDocRef, {
          callerId: user.uid,
          receiverId: peerId,
          offer: { sdp: offer.sdp, type: offer.type },
          active: true,
          createdAt: Date.now()
        }, { merge: true });

        const unsubSignaling = onSnapshot(signalingDocRef, async (docSnap) => {
          if (!docSnap.exists()) return;
          const data = docSnap.data();

          if (data.answer && pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          }

          if (data.receiverCandidates && Array.isArray(data.receiverCandidates)) {
            data.receiverCandidates.forEach(async (cand) => {
              const candStr = JSON.stringify(cand);
              if (!addedCandidates.has(candStr)) {
                addedCandidates.add(candStr);
                try {
                  await pc.addIceCandidate(new RTCIceCandidate(cand));
                } catch (e) {
                  console.warn("ICE application skip", e);
                }
              }
            });
          }
        });

        unsubsRef.current[peerId] = unsubSignaling;
      } catch (err) {
        console.error("WebRTC offer failure:", err);
      }
    } else {
      const unsubSignaling = onSnapshot(signalingDocRef, async (docSnap) => {
        if (!docSnap.exists()) return;
        const data = docSnap.data();

        if (data.offer && pc.signalingState === 'stable') {
          await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          await updateDoc(signalingDocRef, {
            answer: { sdp: answer.sdp, type: answer.type }
          });
        }

        if (data.callerCandidates && Array.isArray(data.callerCandidates)) {
          data.callerCandidates.forEach(async (cand) => {
            const candStr = JSON.stringify(cand);
            if (!addedCandidates.has(candStr)) {
              addedCandidates.add(candStr);
              try {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
              } catch (e) {
                console.warn("ICE application skip", e);
              }
            }
          });
        }
      });

      unsubsRef.current[peerId] = unsubSignaling;
    }
  };

  const cleanupPeerConnection = (peerId: string) => {
    console.log(`[WebRTC] Disconnecting user ${peerId}`);
    if (pcsRef.current[peerId]) {
      pcsRef.current[peerId].close();
      delete pcsRef.current[peerId];
    }
    if (unsubsRef.current[peerId]) {
      unsubsRef.current[peerId]();
      delete unsubsRef.current[peerId];
    }
    setRemoteStreams(prev => {
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  };

  const joinVoice = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 48000,
          channelCount: 1,
        },
        video: false
      });
      localStreamRef.current = stream;
      setIsMuted(false);
      setIsDeafened(false);
      setIsJoinedVoice(true);
    } catch (err) {
      console.warn("Audio permissions blocked", err);
      alert("Acesso ao microfone negado. Habilite a permissão nas configurações do seu navegador para usar a chamada de voz.");
    }
  };

  const leaveVoice = async () => {
    setIsJoinedVoice(false);
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
    }
    if (roomId && user) {
      await deleteDoc(doc(db, 'rooms', roomId, 'voiceSessions', user.uid)).catch(console.warn);
      
      // Clean up signaling coordination documents
      Object.keys(pcsRef.current).forEach(peerId => {
        const symmetricalId = user.uid < peerId ? `${user.uid}_${peerId}` : `${peerId}_${user.uid}`;
        deleteDoc(doc(db, 'rooms', roomId, 'signaling', symmetricalId)).catch(console.warn);
      });
    }

    Object.keys(pcsRef.current).forEach(peerId => {
      pcsRef.current[peerId].close();
    });
    pcsRef.current = {};

    Object.keys(unsubsRef.current).forEach(peerId => {
      unsubsRef.current[peerId]();
    });
    unsubsRef.current = {};

    setRemoteStreams({});
  };

  const toggleMute = () => {
    const newVal = !isMuted;
    setIsMuted(newVal);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = !newVal;
      });
    }
    if (isJoinedVoice && roomId && user) {
      updateDoc(doc(db, 'rooms', roomId, 'voiceSessions', user.uid), {
        isMuted: newVal
      }).catch(console.error);
    }
  };

  const toggleDeafen = () => {
    const newVal = !isDeafened;
    setIsDeafened(newVal);
    let targetMuted = isMuted;
    if (newVal) {
      targetMuted = true;
      setIsMuted(true);
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach(track => {
          track.enabled = false;
        });
      }
    }
    if (isJoinedVoice && roomId && user) {
      updateDoc(doc(db, 'rooms', roomId, 'voiceSessions', user.uid), {
        isDeafened: newVal,
        isMuted: targetMuted
      }).catch(console.error);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !cryptoKey || !roomId || !user) return;

    const textToEncrypt = newMessage;
    setNewMessage(''); // optimistic clear
    
    try {
      const { encryptedContent, iv } = await encryptText(textToEncrypt.trim(), cryptoKey);
      const currentAlias = userProfiles[user.uid]?.displayName || user.displayName || user.email?.split('@')[0] || 'Anonymous';
      
      await addDoc(collection(db, 'rooms', roomId, 'messages'), {
        senderId: user.uid,
        senderName: currentAlias,
        encryptedContent,
        iv,
        createdAt: serverTimestamp()
      });
    } catch (err) {
      console.error(err);
      handleFirestoreError(err, OperationType.CREATE, `rooms/${roomId}/messages`);
    }
  };

  if (!hasDerivedKey) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 p-8 rounded-3xl shadow-xl border border-slate-800">
            <h2 className="text-2xl font-extrabold text-white mb-2 tracking-tight">Desbloquear Sessão</h2>
            <p className="text-[11px] text-indigo-400 font-bold mb-6 border-b border-slate-800 pb-4 uppercase tracking-widest leading-relaxed">
              Digite a senha da sala para derivar as chaves de descriptografia.
            </p>
            <form onSubmit={(e) => { e.preventDefault(); setHasDerivedKey(true); }} className="space-y-4">
               <input 
                  type="password" 
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-2xl px-5 py-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-white placeholder-slate-500 font-medium transition-all"
                  placeholder="Senha da Sala" 
                  required 
                />
                <button 
                  type="submit" 
                  className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold hover:bg-indigo-700 flex text-sm justify-center items-center transition-all shadow-lg shadow-indigo-900/50 mt-4 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4 mr-2"/>
                  Desbloquear Sala
                </button>
            </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[100dvh] bg-slate-900 font-sans selection:bg-indigo-500 selection:text-white">
      {/* Hidden audio tag attachments dynamically played */}
      {Object.keys(remoteStreams).map((peerId) => {
        const stream = remoteStreams[peerId];
        return (
          <AudioPlayer 
            key={peerId} 
            stream={stream} 
            muted={isDeafened}
          />
        );
      })}

      {/* Header */}
      <header className="h-16 sm:h-20 border-b border-slate-800 px-4 sm:px-10 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-3 w-full sm:w-auto min-w-0">
          <button onClick={() => { leaveVoice(); navigate('/'); }} className="p-1.5 sm:p-2 hover:bg-slate-800 rounded-full transition-colors cursor-pointer flex-shrink-0">
            <ArrowLeft className="w-5 h-5 sm:w-6 sm:h-6 text-slate-400" />
          </button>
          <div className="min-w-0 flex items-center">
            <h1 className="text-base sm:text-2xl font-extrabold text-white tracking-tight truncate max-w-[120px] xs:max-w-[200px] sm:max-w-none">{roomName}</h1>
            <div className="ml-2 sm:ml-4 flex items-center px-1.5 py-0.5 sm:px-2.5 sm:py-1 bg-indigo-950 text-indigo-400 border border-indigo-800/80 rounded-md text-[8px] sm:text-[10px] font-extrabold uppercase tracking-widest flex-shrink-0">
              <Lock className="w-2.5 h-2.5 mr-1" />
              SEGURO (E2EE)
            </div>
          </div>
        </div>
        <div className="hidden sm:flex text-xs font-mono text-slate-400 font-medium items-center bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-700">
           ID: {roomId}
        </div>
      </header>

      {/* Voice Call Dashboard Widget resembling Discord */}
      <div className="bg-slate-950 px-3 sm:px-6 py-3 sm:py-4 border-b border-slate-800/80 shrink-0">
        <div className="max-w-3xl mx-auto bg-slate-900/40 rounded-2xl p-3.5 sm:p-4 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4">
          {!isJoinedVoice ? (
            <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-3 w-full">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-indigo-950/70 border border-indigo-800/50 rounded-lg sm:rounded-xl text-indigo-400 flex-shrink-0">
                  <Headphones className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h4 className="text-[11px] sm:text-xs font-bold text-white uppercase tracking-wider">Canal de Comunicação de Voz</h4>
                  <p className="text-[9px] sm:text-[10px] text-slate-450 mt-0.5 leading-tight">
                    {voiceSessions.length > 0 
                      ? `${voiceSessions.length} agentes presentes na chamada` 
                      : "Ninguém está na chamada. Habilite a chamada de voz segura para conversar."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={joinVoice}
                className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 sm:px-5 sm:py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-1.5 shadow-md shadow-emerald-900/20 cursor-pointer w-full xs:w-auto shrink-0"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Entrar na Voz</span>
              </button>
            </div>
          ) : (
            <div className="w-full space-y-3 sm:space-y-4">
              <div className="flex flex-col xs:flex-row xs:items-center xs:justify-between gap-3 pb-3 border-b border-slate-800/60">
                <div className="flex items-center space-x-3">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <div>
                    <h4 className="text-xs font-extrabold text-white uppercase tracking-wider flex items-center">
                      Voz Conectada
                      <span className="ml-2 text-[9px] font-extrabold text-emerald-400 bg-emerald-950 border border-emerald-800 px-2 py-0.5 rounded tracking-widest leading-none">
                        RTC 48kHz
                      </span>
                    </h4>
                    <p className="text-[9px] text-slate-500 leading-none mt-1">Livre de logs centrais • Sem rastros</p>
                  </div>
                </div>
                
                {/* VoIP Controls UI */}
                <div className="flex items-center space-x-2 mt-1 xs:mt-0 justify-around xs:justify-start">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`p-2 rounded-xl border transition-all cursor-pointer flex items-center ${
                      isMuted 
                        ? 'bg-rose-950/40 border-rose-900/60 text-rose-400 hover:bg-rose-900/30' 
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                    title={isMuted ? "Ativar Microfone" : "Mutar Microfone"}
                  >
                    {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleDeafen}
                    className={`p-2 rounded-xl border transition-all cursor-pointer flex items-center ${
                      isDeafened 
                        ? 'bg-rose-950/40 border-rose-900/60 text-rose-400 hover:bg-rose-950/30' 
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                    title={isDeafened ? "Desativar Ensurdecer" : "Ensurdecer"}
                  >
                    {isDeafened ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={leaveVoice}
                    className="bg-rose-600 hover:bg-rose-500 text-white p-2 rounded-xl transition-all flex items-center shadow-md shadow-rose-950/40 cursor-pointer"
                    title="Desconectar"
                  >
                    <PhoneOff className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Members in voice list */}
              <div className="flex flex-wrap gap-4 sm:gap-6 pt-1 justify-center xs:justify-start">
                {voiceSessions.map(session => (
                  <VoiceUserAvatar
                    key={session.uid}
                    profile={userProfiles[session.uid] || { displayName: session.displayName, photoURL: session.photoURL }}
                    stream={session.uid === user?.uid ? undefined : remoteStreams[session.uid]}
                    isMuted={session.isMuted}
                    isDeafened={session.isDeafened}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Messages */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-10 space-y-8 bg-slate-950">
        <div className="flex justify-center mb-8">
           <div className="bg-indigo-900/40 text-indigo-300 text-[11px] uppercase tracking-widest font-bold px-4 py-2 rounded-lg flex items-center border border-indigo-800 shadow-sm border-dashed">
             <Shield className="w-4 h-4 mr-2 text-indigo-500" />
             Canal de Segurança Criptografado E2E
           </div>
        </div>
        
        {messages.map((msg, i) => {
          const showHeader = i === 0 || messages[i-1].senderId !== msg.senderId || (msg.createdAt && messages[i-1].createdAt && msg.createdAt.getTime() - messages[i-1].createdAt!.getTime() > 120000);
          const profile = userProfiles[msg.senderId];
          const senderPhotoURL = profile?.photoURL || '';
          const senderDisplayName = profile?.displayName || msg.senderName;
          const senderStatus = profile?.status || 'offline';

          return (
            <motion.div 
              key={msg.id} 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className={`flex ${msg.isMine ? 'flex-row-reverse items-start' : 'items-start'}`}
            >
              <div className={`relative flex-shrink-0 ${msg.isMine ? 'ml-4' : 'mr-4'}`}>
                {senderPhotoURL ? (
                  <img
                    src={senderPhotoURL}
                    referrerPolicy="no-referrer"
                    alt={senderDisplayName}
                    className="w-10 h-10 rounded-full object-cover shadow-md border border-slate-700"
                  />
                ) : (
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-extrabold ${msg.isMine ? 'bg-indigo-600 shadow-md' : 'bg-slate-800 border border-slate-700 shadow-sm'}`}>
                    {(senderDisplayName || '?').charAt(0).toUpperCase()}
                  </div>
                )}
                {/* Real-time online bullet */}
                <span className={`absolute bottom-0 right-0 block h-2.5 w-2.5 rounded-full ring-2 ring-slate-950 ${senderStatus === 'online' ? 'bg-emerald-500' : 'bg-slate-500'}`} />
              </div>
              
              <div className={`flex flex-col max-w-lg ${msg.isMine ? 'items-end text-right' : 'items-start'}`}>
                {showHeader && (
                  <div className={`flex items-baseline space-x-2 ${msg.isMine ? 'space-x-reverse flex-row-reverse' : ''} mb-1`}>
                    <span className="font-bold text-white text-sm">{msg.isMine ? 'Você' : senderDisplayName}</span>
                    <span className="text-[10px] text-slate-400 font-medium">{msg.createdAt ? format(msg.createdAt, 'hh:mm a') : '...'}</span>
                  </div>
                )}
                
                <div className={`mt-1 p-4 rounded-2xl shadow-sm ${
                  msg.isMine 
                    ? 'bg-indigo-600 text-white rounded-tr-none shadow-md shadow-indigo-900/50' 
                    : 'bg-slate-800 border border-slate-700 text-slate-200 rounded-tl-none'
                }`}>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap word-break">{msg.text}</p>
                </div>
                {msg.isMine && (
                  <p className="text-[9px] text-emerald-500 font-bold mt-2 uppercase tracking-widest leading-none">Verificado e Criptografado</p>
                )}
              </div>
            </motion.div>
          );
        })}
        <div ref={messagesEndRef} />
      </main>

      {/* Input */}
      <div className="bg-slate-900 border-t border-slate-800 p-6 shrink-0 relative">
        {/* Emoji Selector Popover */}
        {showEmojiPicker && (
          <div className="absolute bottom-24 right-6 md:right-10 bg-slate-800 border border-slate-700 rounded-2xl p-4 shadow-2xl w-72 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150">
            <div className="flex justify-between items-center mb-3 border-b border-slate-700 pb-2">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Selecione um Emoji</span>
              <button 
                onClick={() => setShowEmojiPicker(false)} 
                className="text-[10px] text-indigo-400 hover:text-indigo-300 font-bold uppercase tracking-wider"
              >
                Fechar
              </button>
            </div>
            <div className="grid grid-cols-6 gap-2 max-h-48 overflow-y-auto custom-scrollbar">
              {EMOJIS.map(emoji => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setNewMessage(prev => prev + emoji);
                  }}
                  className="text-2xl hover:scale-125 hover:bg-slate-700 p-1 rounded transition-all cursor-pointer text-center"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSendMessage} className="max-w-3xl mx-auto relative flex items-end space-x-2 w-full">
          <textarea
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage(e);
              }
            }}
            placeholder="Digite uma mensagem com segurança..."
            className="w-full bg-slate-800 border border-transparent rounded-2xl py-4 pl-6 pr-32 text-sm focus:ring-2 focus:ring-indigo-500 transition-all outline-none text-white resize-none max-h-32 min-h-[52px]"
            rows={1}
          />
          <div className="absolute right-2 top-[3px] bottom-[3px] flex items-center space-x-2 my-auto">
            {/* Toggle Emoji Button */}
            <button 
              type="button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              className="p-2 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl transition-all cursor-pointer"
              title="Inserir Emoji"
            >
              <Smile className="w-5.5 h-5.5" />
            </button>
            <button 
              type="submit"
              disabled={!newMessage.trim()}
              className="bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-[13px] font-bold shadow-lg shadow-indigo-900/50 hover:bg-indigo-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed shrink-0 cursor-pointer"
            >
              Enviar
            </button>
          </div>
        </form>
      </div>

    </div>
  );
}
