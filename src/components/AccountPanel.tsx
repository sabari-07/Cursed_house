import { useEffect, useRef, useState } from 'react'
import { AccountError, MIN_PASSWORD, ONLINE, resetPassword, signIn, signUp, type Account } from '../game/accounts'
import { houseSays, ONE_MORE_TRY, PASSWORDS_DIFFER, SHUT_OUT } from '../game/houseVoice'
import type { LandingScene } from '../scenes/LandingScene'

export type AccountMode = 'signin' | 'signup' | 'reset'

interface Props {
  onDone: (a: Account) => void
  onClose: () => void
  /** Which tab opens first. */
  mode?: AccountMode
  /** The landing scene: the shake's thud goes through its sound (and its mute). */
  scene?: LandingScene | null
  /** Play without an account (not offered to a guest who is signing up). */
  onGuest?: () => void
  /** A guest signing up: what they won comes with them. */
  carrying?: boolean
}

/** A wrong password: the box is struck and rattles (a heavy door slam, already in the game and credited). */
const THUD = '/audio/door-slam.mp3'
/** Wrong tries before the box shakes and closes. */
const MAX_TRIES = 2
/** How long one shake lasts (ms); the CSS animation has the same length. */
const SHAKE_MS = 520

/**
 * The popup is the owner's painting of a witch pointing at a blank board (1536 x 1024, transparent
 * around her). The form is page text laid on the board's planks, inside FACE (image px, measured on
 * a 25 px grid): clear of the cobwebs in the corners, her claws over the top edge and her fingertip
 * at the left. The form starts at the top of FACE in every mode, so her fingertip (about x 830,
 * y 520-560) always points at the SIGN IN / SIGN UP tabs and never covers a field's label.
 * On a phone held sideways only the board is shown (BOARD), with the form on it.
 */
const ART = { url: '/landing/acct-witch.webp', w: 1536, h: 1024 }
const FACE = { x0: 760, y0: 430, x1: 1420, y1: 925 }
const BOARD = { x0: 660, y0: 240, x1: 1510, y1: 985 }
const pct = (v: number, of: number) => `${(v / of) * 100}%`
const FACE_STYLE = { left: pct(FACE.x0, ART.w), top: pct(FACE.y0, ART.h), width: pct(FACE.x1 - FACE.x0, ART.w), height: pct(FACE.y1 - FACE.y0, ART.h) }
// background-size and -position that show exactly the board in a box of any size
const BOARD_BG = {
  size: `${(ART.w / (BOARD.x1 - BOARD.x0)) * 100}% ${(ART.h / (BOARD.y1 - BOARD.y0)) * 100}%`,
  pos: `${(BOARD.x0 / (ART.w - (BOARD.x1 - BOARD.x0))) * 100}% ${(BOARD.y0 / (ART.h - (BOARD.y1 - BOARD.y0))) * 100}%`,
}

/**
 * SIGN IN / SIGN UP over the landing. A wrong password shakes the box with a
 * thud; the second wrong try shakes it and closes it. FORGOT PASSWORD sets a
 * new password: online with the recovery code shown once at sign-up; in the
 * browser-only build with the name alone.
 */
export function AccountPanel({ onDone, onClose, mode: firstMode = 'signin', scene = null, onGuest, carrying = false }: Props) {
  const [mode, setMode] = useState<AccountMode>(firstMode)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [code, setCode] = useState('')
  /** Online sign-up: the new account and its recovery code, shown once before the game goes on. */
  const [made, setMade] = useState<{ account: Account; code: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [shake, setShake] = useState(0)
  const [closing, setClosing] = useState(false)
  const tries = useRef(0)
  const timers = useRef<number[]>([])
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    void scene?.preloadClip(THUD)
    const t = timers.current
    return () => t.forEach(id => window.clearTimeout(id))
  }, [scene])

  const switchTo = (m: AccountMode) => { setMode(m); setError(null); setConfirm(''); setPassword('') }

  /** A wrong password: the thud and the shake start together; the second time the box then closes. */
  const wrong = () => {
    tries.current += 1
    void scene?.playRecording(THUD, tries.current >= MAX_TRIES ? 0.9 : 0.6)
    setShake(n => n + 1)
    if (tries.current >= MAX_TRIES) {
      setClosing(true)
      timers.current.push(window.setTimeout(() => onCloseRef.current(), SHAKE_MS + 350))
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    if (mode !== 'signin' && password !== confirm) {
      setError(PASSWORDS_DIFFER)
      return
    }
    setBusy(true)
    try {
      if (mode === 'signup') {
        const a = await signUp(name, password)
        if (a.recoveryCode) { const { recoveryCode, ...account } = a; setMade({ account, code: recoveryCode }); return }
        onDone(a)
      } else onDone(mode === 'reset' ? await resetPassword(name, password, code) : await signIn(name, password))
    } catch (err) {
      // every error is said by the house, picked by its code (the same offline and online)
      const said = houseSays(err instanceof AccountError ? err.code : undefined)
      setError(said)
      if (mode === 'signin' && err instanceof AccountError && err.code === 'BadCredentials') {
        wrong()
        setPassword('')
        setError(tries.current >= MAX_TRIES ? SHUT_OUT : `${said} ${ONE_MORE_TRY}`)
      }
    } finally {
      setBusy(false)
    }
  }


  /** The witch and her board; the form's fields sit on the board's planks. */
  const art = (
    <>
      <img className="acct-art" src={ART.url} alt="" aria-hidden="true" draggable={false} />
      {!made && <button type="button" className="acct-close" aria-label="Close" onClick={onClose}>✕</button>}
    </>
  )
  // the rules for the form, in the grid cell beside its last field (online reset fills both cells, so its rules take a row). The SIGN IN tab leads back from a reset.
  const hint = mode === 'signup' ? `Username: 3 to 16 letters or digits. Password: at least ${MIN_PASSWORD} characters.`
    : ONLINE ? `The code is from sign-up. Password: at least ${MIN_PASSWORD} characters.`
    : `Type your username and a new password of at least ${MIN_PASSWORD} characters.`
  const title = mode === 'signup' ? 'JOIN THE HOUSE' : mode === 'reset' ? 'FORGOT PASSWORD' : 'WELCOME BACK'

  return (
    <div className={`acct-backdrop ${closing ? 'is-closing' : ''}`} onClick={made ? undefined : onClose}>
      {made ? (
        <section className="acct acct-code" role="dialog" aria-label="Your recovery code" onClick={e => e.stopPropagation()}>
          {art}
          <div className="acct-face" style={FACE_STYLE}>
            <p className="acct-title">WRITE THIS DOWN</p>
            <p className="acct-hint">This is your recovery code. If you forget your password, it is the only way back into your account. It will not be shown again.</p>
            <div className="acct-code-value" aria-label="Recovery code">{made.code}</div>
            <button type="button" className="acct-go" onClick={() => { void navigator.clipboard?.writeText(made.code).catch(() => undefined) }}>COPY THE CODE</button>
            <button type="button" className="acct-go" onClick={() => onDone(made.account)}>I HAVE SAVED IT, GO ON</button>
          </div>
        </section>
      ) : (
      <form key={shake} className={`acct ${shake ? 'is-shaking' : ''}`} onClick={e => e.stopPropagation()} onSubmit={submit}
        aria-label={mode === 'signup' ? 'Sign up' : mode === 'reset' ? 'Reset password' : 'Sign in'}>
        {art}
        <div className="acct-face" style={FACE_STYLE}>
        <p className="acct-title" aria-hidden="true">{title}</p>
        <div className="acct-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'is-on' : ''} onClick={() => switchTo('signin')}>SIGN IN</button>
          <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'is-on' : ''} onClick={() => switchTo('signup')}>SIGN UP</button>
        </div>
        <div className="acct-fields">
        <label>
          <span>Username</span>
          <input autoFocus value={name} onChange={e => setName(e.target.value)} maxLength={16} autoComplete="username" required />
        </label>
        {mode === 'reset' && ONLINE && (
          <label>
            <span>Recovery code</span>
            <input name="code" value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={20} autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX" required />
          </label>
        )}
        <label className="acct-pass">
          <span>{mode === 'reset' ? 'New password' : 'Password'}</span>
          <input type="password" name="password" value={password} onChange={e => setPassword(e.target.value)}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required minLength={mode === 'signin' ? 1 : MIN_PASSWORD} />
        </label>
        {mode !== 'signin' && (
          <label>
            <span>{mode === 'reset' ? 'Confirm new password' : 'Confirm password'}</span>
            <input type="password" name="confirm" value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" required minLength={MIN_PASSWORD} />
          </label>
        )}
        {mode !== 'signin' && <p className={`acct-hint ${mode === 'reset' && ONLINE ? 'is-wide' : ''}`}>{hint}</p>}
        </div>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <button type="submit" className="acct-go" disabled={busy}>{busy ? '…' : mode === 'signup' ? 'SIGN UP' : mode === 'reset' ? 'SET NEW PASSWORD' : 'SIGN IN'}</button>
        {mode === 'signin' && <button type="button" className="acct-forgot" onClick={() => switchTo('reset')}>Forgot password?</button>}
        {carrying && mode === 'signup' && <p className="acct-carry">What you won as a guest moves to your new account.</p>}
        {/* one line under the button: what a guest's sign-up keeps, or where the account is kept */}
        {mode !== 'reset' && !(carrying && mode === 'signup') && <p className="acct-note">{ONLINE ? 'Your account is kept by the house: sign in on any device.' : 'Your account is saved in this browser only.'}</p>}
        {onGuest && <button type="button" className="acct-guest" onClick={onGuest}>or PLAY AS A GUEST, no account needed</button>}
        </div>
      </form>
      )}
      <style>{`
        .acct-backdrop { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; background: rgba(0, 0, 0, .5);
          animation: acctIn .3s ease both; transition: background .25s ease; }
        .acct-backdrop.is-closing { animation: acctOut .35s ease ${SHAKE_MS}ms both; pointer-events: none; }
        @keyframes acctIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes acctOut { to { opacity: 0; } }

        /* the witch and her board: the whole picture, as large as the screen allows (3:2) */
        .acct { position: relative; width: min(96vw, calc(95vh * ${ART.w / ART.h})); aspect-ratio: ${ART.w} / ${ART.h};
          color: #efe3cb; font-family: Georgia, 'Times New Roman', serif;
          /* --u: the form's rem. The form is painted on the picture, so on a screen where the root size is large next to the
             picture (a short browser window, page zoom) it shrinks with the picture to stay on the board; never below 16 px, so
             its smallest text stays 12 px. 1.7% of the picture's width fits the tallest form (online reset) in FACE. */
          container-type: inline-size; --u: clamp(16px, 1.7cqw, 1rem); }
        .acct-art { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; user-select: none;
          filter: drop-shadow(0 1.25rem 2.5rem rgba(0, 0, 0, .8)); }
        /* the form, on the planks */
        .acct-face { position: absolute; display: flex; flex-direction: column; justify-content: flex-start; gap: calc(.40625 * var(--u));
          overflow-y: auto; overscroll-behavior: contain; padding: 0 calc(.25 * var(--u)); text-shadow: 0 1px 2px rgba(0, 0, 0, .95); }
        /* if the form must scroll (a very small window), the bar is a thin ember on the planks, not the system's grey with arrows.
           Chrome and Safari use the ::-webkit-scrollbar rules (which they ignore once scrollbar-color is set), Firefox the standard ones. */
        @supports not selector(::-webkit-scrollbar) { .acct-face { scrollbar-width: thin; scrollbar-color: rgba(214, 120, 40, .8) rgba(20, 8, 2, .55); } }
        .acct-face::-webkit-scrollbar { width: 6px; }
        .acct-face::-webkit-scrollbar-button { display: none; }
        .acct-face::-webkit-scrollbar-track { background: rgba(20, 8, 2, .55); border-radius: 3px; }
        .acct-face::-webkit-scrollbar-thumb { background: linear-gradient(#e0903a, #8a3a0e); border-radius: 3px; }
        .acct-close { position: absolute; left: 89.5%; top: 26.5%; width: 2.25rem; height: 2.25rem; border-radius: 50%; padding: 0; cursor: pointer;
          font: 1rem Georgia, serif; color: #ffd9c2; background: radial-gradient(circle, #8c1a0f, #3a0904); border: 2px solid #e0723a;
          box-shadow: 0 0 .75rem rgba(255, 90, 30, .7); }
        .acct-close:hover, .acct-close:focus-visible { box-shadow: 0 0 1.1rem rgba(255, 120, 50, .95); outline: none; }

        .acct-title { margin: 0; text-align: center; font: calc(2 * var(--u))/1 'Creepster', Georgia, serif; letter-spacing: .06em; color: #ff9a3c;
          text-shadow: 0 0 calc(.5 * var(--u)) rgba(255, 120, 30, .9), 0 0 calc(1.4 * var(--u)) rgba(255, 80, 10, .6), 2px 2px 0 #2a0a00; }
        .acct-tabs { display: flex; gap: calc(.5 * var(--u)); }
        .acct-tabs button { flex: 1; font: calc(.75 * var(--u)) Georgia, serif; letter-spacing: .18em; padding: calc(.5 * var(--u)) calc(.375 * var(--u)); cursor: pointer; color: rgba(239, 227, 203, .65);
          background: rgba(0, 0, 0, .45); border: 1px solid rgba(200, 40, 30, .35); border-radius: calc(.375 * var(--u)); }
        .acct-tabs button.is-on { color: #fff1e4; border-color: #e0453a; background: rgba(110, 14, 10, .55);
          box-shadow: 0 0 calc(.6 * var(--u)) rgba(224, 69, 58, .65), inset 0 0 calc(.5 * var(--u)) rgba(224, 69, 58, .35); }
        .acct-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: calc(.4375 * var(--u)) calc(.75 * var(--u)); }
        .acct label { position: relative; display: grid; gap: calc(.25 * var(--u)); font-size: calc(.75 * var(--u)); letter-spacing: .08em; color: rgba(239, 227, 203, .85); }
        .acct input { min-width: 0; font: calc(1 * var(--u)) Georgia, serif; color: #f6ead2; background: rgba(0, 0, 0, .6); border: 1px solid rgba(243, 218, 172, .35);
          border-radius: calc(.25 * var(--u)); padding: calc(.4375 * var(--u)) calc(.625 * var(--u)); }
        .acct input:focus { outline: none; border-color: #f0b356; box-shadow: 0 0 0 2px rgba(240, 179, 86, .3), 0 0 calc(.75 * var(--u)) rgba(240, 140, 40, .45); }
        .acct-hint { margin: 0; font-size: calc(.75 * var(--u)); font-style: italic; color: rgba(239, 227, 203, .7); }
        /* the rules for a new name and password sit in the grid cell beside the last field */
        .acct-fields .acct-hint { align-self: end; line-height: 1.35; }
        .acct-fields .acct-hint.is-wide { grid-column: 1 / -1; }
        .acct-error { margin: 0; font-size: calc(.8125 * var(--u)); color: #ff6a5c; }
        /* the main button glows like a lantern */
        .acct-go { font: calc(.8125 * var(--u)) Georgia, serif; letter-spacing: .22em; color: #fff3e0; cursor: pointer; padding: calc(.625 * var(--u)); border-radius: calc(.5 * var(--u));
          background: linear-gradient(180deg, #7a3a0e, #3a1504); border: 2px solid #f0a040;
          box-shadow: 0 0 calc(.75 * var(--u)) rgba(255, 150, 40, .65), inset 0 0 calc(.6 * var(--u)) rgba(255, 170, 60, .3); }
        .acct-go:hover, .acct-go:focus-visible { outline: none; box-shadow: 0 0 calc(1.2 * var(--u)) rgba(255, 160, 50, .9), inset 0 0 calc(.75 * var(--u)) rgba(255, 180, 70, .4); }
        .acct-go:disabled { opacity: .5; cursor: wait; }
        .acct-forgot, .acct-guest { align-self: center; font: italic calc(.75 * var(--u)) Georgia, serif; color: rgba(240, 179, 86, .95); background: transparent; border: 0;
          cursor: pointer; padding: 2px; text-decoration: underline; text-underline-offset: calc(.1875 * var(--u)); }
        .acct-forgot { margin-top: calc(-.25 * var(--u)); }
        .acct-forgot:hover, .acct-guest:hover { color: #ffd38a; }
        .acct-carry { margin: 0; font-size: calc(.75 * var(--u)); color: #f0b356; text-align: center; }
        .acct-note { margin: 0; font-size: calc(.75 * var(--u)); text-align: center; color: rgba(239, 227, 203, .55); }
        .acct-code .acct-face { text-align: center; }
        .acct-code-value { font: calc(1.625 * var(--u)) 'Courier New', monospace; letter-spacing: .12em; color: #f0b356; user-select: all; -webkit-user-select: all;
          padding: calc(.625 * var(--u)); border: 1px dashed rgba(240, 179, 86, .6); background: rgba(0, 0, 0, .5); }

        /* a wrong password: the witch and her board are struck and rattle side to side, settling */
        .acct.is-shaking { animation: acctShake ${SHAKE_MS}ms cubic-bezier(.36, .07, .19, .97) both; }
        @keyframes acctShake {
          0% { transform: translateX(0); } 8% { transform: translateX(-.875rem) rotate(-1deg); } 20% { transform: translateX(.75rem) rotate(.8deg); }
          32% { transform: translateX(-.625rem) rotate(-.6deg); } 46% { transform: translateX(.5rem); } 60% { transform: translateX(-.3125rem); }
          74% { transform: translateX(.1875rem); } 88% { transform: translateX(-1px); } 100% { transform: translateX(0); } }
        @media (prefers-reduced-motion: reduce) { .acct.is-shaking { animation: none; } }

        /* a phone held sideways (and its keyboard open), or any window where the picture would be too small to hold the form
           (picture under ~885 px wide, where the tallest form would not fit at its 12 px smallest text): no room for the witch, only her board, which grows with its form; the page scrolls */
        @media (max-height: 620px), (max-width: 920px) {
          .acct-backdrop { overflow-y: auto; place-items: start center; padding: .5rem 0; scrollbar-width: thin; scrollbar-color: rgba(214, 120, 40, .8) rgba(20, 8, 2, .7); }
          .acct-backdrop::-webkit-scrollbar { width: 6px; }
          .acct-backdrop::-webkit-scrollbar-button { display: none; }
          .acct-backdrop::-webkit-scrollbar-track { background: rgba(20, 8, 2, .7); }
          .acct-backdrop::-webkit-scrollbar-thumb { background: linear-gradient(#e0903a, #8a3a0e); border-radius: 3px; }
          .acct { width: min(36rem, 84vw); aspect-ratio: auto; background: url('${ART.url}') ${BOARD_BG.pos} / ${BOARD_BG.size} no-repeat; border-radius: .5rem; }
          .acct-art { display: none; }
          /* the board stretches with its form, so her fingertip (image x 825, 19% of the board) can land at any row: the form starts right of it */
          .acct-face { position: static; gap: .4375rem; overflow: visible; padding: 9% 9.5% 7.5% 21%; width: auto !important; height: auto !important; }
          .acct-close { left: auto; right: 4%; top: 4%; width: 1.875rem; height: 1.875rem; font-size: .875rem; }
          .acct-title { font-size: 1.5rem; }
          .acct input { padding: .375rem .5625rem; }
          .acct-go { padding: .5rem; }
          .acct-tabs button { padding: .375rem; }
          .acct label { gap: 2px; }
          .acct-note { display: none; }
        }
        @media (max-width: 560px) { .acct-fields { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
    </div>
  )
}
