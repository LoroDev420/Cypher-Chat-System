import React, { useState } from 'react';
import { signInWithEmail, registerWithEmail } from '../lib/firebase';
import { Lock, Shield, MessageSquare, Zap, Eye, EyeOff, Mail, User, AlertCircle, ArrowRight, Check, RefreshCw } from 'lucide-react';

// Generates an interactive random captcha text
const generateCaptchaText = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Evita caracteres ambíguos como O, 0, I, 1
  let text = '';
  for (let i = 0; i < 5; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
};

// Distort characters with lines and dots inside high-end HTML5 canvas
const drawCaptcha = (canvas: HTMLCanvasElement, text: string) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  // Subtle gradient background matching the Cypher dark futuristic design
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, '#0b0f19');
  gradient.addColorStop(1, '#111827');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  // Security noise lines
  for (let i = 0; i < 6; i++) {
    ctx.strokeStyle = `rgba(${Math.floor(Math.random() * 80 + 100)}, ${Math.floor(Math.random() * 80 + 100)}, 240, 0.4)`;
    ctx.lineWidth = Math.random() * 1.5 + 1;
    ctx.beginPath();
    ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
    ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
    ctx.stroke();
  }
  
  // Background noise dots
  for (let i = 0; i < 35; i++) {
    ctx.fillStyle = `rgba(129, 140, 248, ${Math.random() * 0.25})`;
    ctx.beginPath();
    ctx.arc(Math.random() * canvas.width, Math.random() * canvas.height, Math.random() * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  
  // Custom font selection and distortion
  ctx.textBaseline = 'middle';
  const fonts = ['Arial', 'Courier New', 'Verdana', 'Georgia', 'Impact'];
  
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const fontSize = Math.floor(Math.random() * 6 + 26);
    ctx.font = `bold ${fontSize}px ${fonts[Math.floor(Math.random() * fonts.length)]}`;
    ctx.fillStyle = `rgb(${Math.floor(Math.random() * 60 + 140)}, ${Math.floor(Math.random() * 60 + 140)}, 255)`;
    
    ctx.save();
    const x = 20 + i * 38 + (Math.random() * 4 - 2);
    const y = canvas.height / 2 + (Math.random() * 6 - 3);
    
    ctx.translate(x, y);
    const angle = (Math.random() * 24 - 12) * Math.PI / 180;
    ctx.rotate(angle);
    
    ctx.fillText(char, 0, 0);
    ctx.restore();
  }
};

export default function Login() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  // States for the interactive client-side reCAPTCHA
  const [captchaVerified, setCaptchaVerified] = useState(false);
  const [captchaValue, setCaptchaValue] = useState('');
  const [captchaInput, setCaptchaInput] = useState('');
  const [captchaOpen, setCaptchaOpen] = useState(false);
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [captchaError, setCaptchaError] = useState('');

  const handleCaptchaCheckboxClick = () => {
    if (captchaVerified || captchaLoading) return;
    setCaptchaLoading(true);
    setError('');
    
    // Simulate browser environment security check (700ms) before popping up the actual challenge
    setTimeout(() => {
      const initialCode = generateCaptchaText();
      setCaptchaValue(initialCode);
      setCaptchaInput('');
      setCaptchaError('');
      setCaptchaOpen(true);
    }, 700);
  };


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    // Block submission if captcha is not completed
    if (!captchaVerified) {
      setError('Por favor, ative e complete a verificação de segurança (Não sou um robô).');
      setLoading(false);
      return;
    }

    try {
      if (mode === 'signin') {
        if (!email || !password) {
          throw new Error('Por favor, preencha todos os campos.');
        }
        await signInWithEmail(email, password);
      } else if (mode === 'signup') {
        if (!email || !password || !displayName) {
          throw new Error('Por favor, preencha todos os campos.');
        }
        if (password.length < 6) {
          throw new Error('A senha deve ter pelo menos 6 caracteres.');
        }
        await registerWithEmail(email, password, displayName);
      }
    } catch (err: any) {
      console.error('Auth error', err);
      // Map firebase error messages to beautiful pt-BR strings
      let msg = err.message || 'Erro ao realizar autenticação.';
      
      if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        msg = 'Credenciais inválidas. Verifique seu e-mail e senha.';
      } else if (err.code === 'auth/invalid-email') {
        msg = 'O formato do e-mail é inválido.';
      } else if (err.code === 'auth/email-already-in-use') {
        msg = 'Este e-mail já está sendo utilizado.';
      } else if (err.code === 'auth/weak-password') {
        msg = 'A senha informada deve ter pelo menos 6 caracteres.';
      } else if (err.code === 'auth/admin-restricted-operation') {
        msg = 'Esta operação foi restringida. Verifique suas configurações do Firebase.';
      } else if (err.code === 'auth/operation-not-allowed') {
        msg = `Este método de login está desativado no console do Firebase. Ative "E-mail/senha" nas configurações do seu projeto Firebase.`;
      }
      
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-slate-100 px-4">
      <div className="max-w-md w-full bg-slate-900/90 p-6 sm:p-10 rounded-3xl shadow-2xl flex flex-col items-center border border-slate-800 backdrop-blur-xl relative overflow-hidden">
        
        {/* Glow effect decorative */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-1 bg-indigo-500/20 blur-md rounded-full"></div>

        <div className="bg-gradient-to-tr from-indigo-700 to-indigo-500 text-white p-4 rounded-2xl mb-6 shadow-lg shadow-indigo-950/50">
          <Shield className="w-8 h-8" />
        </div>
        
        <h1 className="text-3xl font-extrabold tracking-tight text-white mb-1 text-center">CYPHER</h1>
        <p className="text-[10px] uppercase tracking-[0.2em] text-indigo-400 font-bold mb-6 text-center leading-relaxed">
          Criptografia E2E. Privado. Seguro.
        </p>

        {/* Auth Mode Tabs */}
        <div className="flex w-full bg-slate-950 p-1.5 rounded-2xl mb-6 border border-slate-800">
          <button
            type="button"
            onClick={() => { setMode('signin'); setError(''); setCaptchaVerified(false); setCaptchaLoading(false); setCaptchaOpen(false); }}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
              mode === 'signin' 
                ? 'bg-indigo-600 text-white shadow-md' 
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(''); setCaptchaVerified(false); setCaptchaLoading(false); setCaptchaOpen(false); }}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
              mode === 'signup' 
                ? 'bg-indigo-600 text-white shadow-md' 
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Registrar
          </button>
        </div>

        {error && (
          <div className="w-full bg-red-950/50 border border-red-500/30 text-red-200 p-3.5 rounded-2xl text-xs mb-5 flex items-start space-x-2.5 animate-fadeIn">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
            <div className="leading-normal">
              {error}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="w-full space-y-4">
          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Seu Nome / Apelido</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-500">
                  <User className="w-4 h-4" />
                </span>
                <input
                  type="text"
                  required
                  placeholder="Ex: LoroDev"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-2xl py-3.5 pl-11 pr-4 text-sm text-white placeholder-slate-600 transition-all outline-none"
                />
              </div>
            </div>
          )}

          <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">E-mail</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-500">
                    <Mail className="w-4 h-4" />
                  </span>
                  <input
                    type="email"
                    required
                    placeholder="voce@exemplo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-2xl py-3.5 pl-11 pr-4 text-sm text-white placeholder-slate-600 transition-all outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Senha</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-500">
                    <Lock className="w-4 h-4" />
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Mínimo de 6 dígitos"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-2xl py-3.5 pl-11 pr-12 text-sm text-white placeholder-slate-600 transition-all outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 flex items-center pr-4 text-slate-500 hover:text-slate-300"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

          {/* Custom Interactive reCAPTCHA */}
          <div className="w-full bg-slate-950/80 p-4 rounded-2xl border border-slate-800 flex items-center justify-between select-none shadow-sm mt-2">
            <div className="flex items-center space-x-3">
              <button
                type="button"
                onClick={handleCaptchaCheckboxClick}
                disabled={captchaVerified || captchaLoading}
                className={`w-6 h-6 rounded-lg border transition-all flex items-center justify-center cursor-pointer ${
                  captchaVerified
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : captchaLoading
                    ? 'border-indigo-500 bg-slate-900'
                    : 'bg-slate-900 border-slate-700 hover:border-indigo-500/50'
                }`}
              >
                {captchaVerified ? (
                  <Check className="w-4 h-4" />
                ) : captchaLoading ? (
                  <svg className="animate-spin h-3.5 w-3.5 text-indigo-400" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                ) : null}
              </button>
              <div className="flex flex-col">
                <span className="text-xs font-bold text-slate-300">Não sou um robô</span>
                <span className="text-[9px] text-slate-500 font-medium">Verificação de Segurança</span>
              </div>
            </div>
            
            <div className="flex flex-col items-center opacity-80">
              <Shield className="w-5 h-5 text-indigo-400" />
              <span className="text-[7.5px] text-slate-500 tracking-widest uppercase font-extrabold mt-0.5">reCAPTCHA</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center space-x-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white py-4 px-4 rounded-2xl font-bold transition-all shadow-xl shadow-indigo-950/40 text-sm mt-6 hover:translate-y-[-1px] active:translate-y-[1px]"
          >
            {loading ? (
              <span className="flex items-center space-x-2">
                <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                <span>Acessando...</span>
              </span>
            ) : (
              <>
                <span>{mode === 'signin' ? 'Entrar no Canal' : 'Criar Nova Chave'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>


        <div className="w-full mt-8 pt-6 border-t border-slate-800/60 space-y-3">
           <div className="flex items-center space-x-2.5 text-[11px] font-semibold text-slate-400">
             <Lock className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
             <span>Criptografia E2E AES-256 local ativa</span>
           </div>
           <div className="flex items-center space-x-2.5 text-[11px] font-semibold text-slate-400">
             <MessageSquare className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
             <span>Sem armazenamento em texto simples</span>
           </div>
        </div>

      </div>

      {captchaOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn" id="captcha-modal">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-sm w-full shadow-2xl relative">
            <h3 className="text-sm font-bold text-white mb-1 uppercase tracking-wider flex items-center space-x-2">
              <Shield className="w-4 h-4 text-indigo-400" />
              <span>Desafio de Segurança</span>
            </h3>
            <p className="text-xs text-slate-400 mb-4 font-medium">Digite os caracteres da imagem distorcida para prosseguir:</p>
            
            {/* Captcha Image Container */}
            <div className="relative rounded-2xl overflow-hidden border border-slate-800 mb-4 flex items-center justify-center bg-slate-950">
              <canvas 
                ref={(el) => {
                  if (el && captchaValue) {
                    drawCaptcha(el, captchaValue);
                  }
                }}
                width={220}
                height={75}
                className="rounded-xl my-2 max-w-full"
              />
              <button
                type="button"
                onClick={() => {
                  const nextCode = generateCaptchaText();
                  setCaptchaValue(nextCode);
                  setCaptchaInput('');
                  setCaptchaError('');
                }}
                className="absolute right-3 top-3 p-2 bg-slate-900 hover:bg-slate-800 text-indigo-400 rounded-xl border border-slate-800 hover:border-indigo-500/30 transition-all cursor-pointer"
                title="Regerar Código"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {captchaError && (
              <p className="text-xs text-red-500 font-bold mb-3 text-center animate-pulse">
                {captchaError}
              </p>
            )}

            {/* Input */}
            <input
              type="text"
              autoFocus
              placeholder="DIGITE AS LETRAS"
              value={captchaInput}
              onChange={(e) => {
                setCaptchaInput(e.target.value.toUpperCase().trim());
                setCaptchaError('');
              }}
              className="w-full text-center tracking-[0.2em] font-mono text-base font-bold bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-2xl py-3 px-4 text-white outline-none mb-4 transition-all"
            />

            {/* Actions */}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setCaptchaOpen(false);
                  setCaptchaLoading(false);
                  setCaptchaInput('');
                  setCaptchaError('');
                }}
                className="flex-1 py-3 text-xs font-bold bg-slate-950 hover:bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-300 rounded-2xl cursor-pointer transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (captchaInput === captchaValue) {
                    setCaptchaVerified(true);
                    setCaptchaOpen(false);
                    setCaptchaLoading(false);
                    setCaptchaError('');
                  } else {
                    setCaptchaError('Código incorreto! Tente novamente.');
                    const nextCode = generateCaptchaText();
                    setCaptchaValue(nextCode);
                    setCaptchaInput('');
                  }
                }}
                className="flex-1 py-3 text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl cursor-pointer transition-all shadow-lg shadow-indigo-950/50"
              >
                Verificar
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
