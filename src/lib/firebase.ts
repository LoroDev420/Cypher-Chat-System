import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signOut as nativeSignOut, 
  signInWithEmailAndPassword as nativeSignInWithEmailAndPassword, 
  createUserWithEmailAndPassword as nativeCreateUserWithEmailAndPassword, 
  updateProfile, 
  signInAnonymously as nativeSignInAnonymously,
  deleteUser as nativeDeleteUser,
  onAuthStateChanged as nativeOnAuthStateChanged
} from 'firebase/auth';
import { 
  getFirestore,
  collection as nativeCollection,
  query as nativeQuery,
  onSnapshot as nativeOnSnapshot,
  setDoc as nativeSetDoc,
  doc as nativeDoc,
  getDoc as nativeGetDoc,
  orderBy as nativeOrderBy,
  deleteDoc as nativeDeleteDoc,
  addDoc as nativeAddDoc,
  updateDoc as nativeUpdateDoc,
  arrayUnion as nativeArrayUnion,
  writeBatch as nativeWriteBatch,
  serverTimestamp as nativeServerTimestamp
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const nativeAuth = getAuth(app);
export const auth = nativeAuth;
export const onAuthStateChanged = nativeOnAuthStateChanged;

// Helper to hash passwords and sensitive tokens securely on the client
async function hashPassword(password: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

// Authentication Helpers
export const signInWithEmail = async (email: string, password: string) => {
  try {
    const userCredential = await nativeSignInWithEmailAndPassword(nativeAuth, email, password);
    return userCredential.user;
  } catch (error: any) {
    console.error('Error signing in with native Firebase Auth:', error);
    throw error;
  }
};

export const registerWithEmail = async (email: string, password: string, displayName: string) => {
  try {
    const userCredential = await nativeCreateUserWithEmailAndPassword(nativeAuth, email, password);
    const user = userCredential.user;
    const avatarUrl = `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(user.uid)}`;
    
    await nativeSetDoc(nativeDoc(db, 'users', user.uid), {
      displayName,
      photoURL: avatarUrl,
      email: user.email,
      status: 'online',
      lastActive: nativeServerTimestamp()
    });
    
    await updateProfile(user, { displayName, photoURL: avatarUrl });
    
    return user;
  } catch (error: any) {
    console.error('Error registering with native Firebase Auth:', error);
    throw error;
  }
};


export const logout = async () => {
  try {
    const user = nativeAuth.currentUser;
    if (user) {
      const userRef = doc(db, 'users', user.uid);
      let currentDispName = user.displayName || user.email?.split('@')[0] || 'Anonymous';
      let currentPhotoURL = user.photoURL || '';
      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data();
          currentDispName = data.displayName || currentDispName;
          currentPhotoURL = data.photoURL || currentPhotoURL;
        }
      } catch (e) {
        console.warn('Could not inspect profile before logout:', e);
      }
      await setDoc(userRef, {
        displayName: currentDispName,
        photoURL: currentPhotoURL,
        status: 'offline',
        lastActive: serverTimestamp(),
      });
    }
    await nativeSignOut(nativeAuth);
  } catch (error) {
    console.error('Error signing out:', error);
    throw error;
  }
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): void {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider: any) => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
}

export const deleteCurAccount = async () => {
  const user = nativeAuth.currentUser;
  if (!user) return;
  try {
    const userRef = doc(db, 'users', user.uid);
    await deleteDoc(userRef);
    try {
      await deleteDoc(doc(db, 'admins', user.uid));
    } catch (_) {}
    await nativeDeleteUser(user);
  } catch (error) {
    console.error('Error deleting account:', error);
    throw error;
  }
};

export async function updateUserProfile(
  uid: string,
  data: { displayName: string; photoURL: string; status: 'online' | 'offline' }
): Promise<void> {
  try {
    const userRef = doc(db, 'users', uid);
    await setDoc(userRef, {
      displayName: data.displayName,
      photoURL: data.photoURL,
      status: data.status,
      lastActive: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

// Transparent Mock database implementations removed

export function collection(dbRef: any, path: string, ...segments: string[]) {
  return nativeCollection(dbRef, path, ...segments);
}

export function doc(dbRefOrCollectionRef: any, path?: string, ...segments: string[]) {
  return nativeDoc(dbRefOrCollectionRef, path!, ...segments);
}

export async function setDoc(docRef: any, data: any, options?: { merge?: boolean }) {
  return nativeSetDoc(docRef, data, options);
}

export async function addDoc(collectionRef: any, data: any) {
  return nativeAddDoc(collectionRef, data);
}

export async function getDoc(docRef: any) {
  return nativeGetDoc(docRef);
}

export async function deleteDoc(docRef: any) {
  return nativeDeleteDoc(docRef);
}

export async function updateDoc(docRef: any, data: any) {
  return nativeUpdateDoc(docRef, data);
}

export function query(collectionRef: any, ...queryConstraints: any[]) {
  return nativeQuery(collectionRef, ...queryConstraints);
}

export function orderBy(field: string, direction?: 'asc' | 'desc') {
  return nativeOrderBy(field, direction);
}

export function arrayUnion(...elements: any[]) {
  return nativeArrayUnion(...elements);
}

export function serverTimestamp() {
  return nativeServerTimestamp();
}

export function writeBatch(dbInstance: any) {
  return nativeWriteBatch(dbInstance);
}

export function onSnapshot(ref: any, onNext: (snapshot: any) => void, onError?: (error: any) => void) {
  return nativeOnSnapshot(ref, onNext, onError);
}

