/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { auth, db, updateUserProfile, onAuthStateChanged, doc, getDoc, setDoc, serverTimestamp, handleFirestoreError, OperationType } from './lib/firebase';


import Login from './components/Login';
import Rooms from './components/Rooms';
import Chat from './components/Chat';

export default function App() {
  const [user, setUser] = useState(auth.currentUser);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return unsub;
  }, []);

  // Track online status of current user
  useEffect(() => {
    if (!user) return;

    let display = user.displayName || user.email?.split('@')[0] || 'Anonymous';
    let photo = user.photoURL || '';

    const initializeAndTrack = async () => {
      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data();
          display = data.displayName || display;
          photo = data.photoURL || photo;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'users/' + user.uid);
      }

      await updateUserProfile(user.uid, {
        displayName: display,
        photoURL: photo,
        status: 'online',
      });
    };

    initializeAndTrack();

    const handleUnloadOrHide = () => {
      const userRef = doc(db, 'users', user.uid);
      setDoc(userRef, {
        displayName: display,
        photoURL: photo,
        status: 'offline',
        lastActive: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.WRITE, 'users/' + user.uid));
    };

    window.addEventListener('beforeunload', handleUnloadOrHide);
    return () => {
      window.removeEventListener('beforeunload', handleUnloadOrHide);
      handleUnloadOrHide();
    };
  }, [user]);

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-950">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500"></div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={user ? <Rooms /> : <Login />} />
        <Route path="/chat/:roomId" element={user ? <Chat /> : <Navigate to="/" />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </BrowserRouter>
  );
}

