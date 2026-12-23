import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Send, Loader2, Play, Lock, ChevronRight, Check, Camera, Video, UserCircle, Plus, Volume2, VolumeX, Mic, MicOff, Headphones } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import CompassStar from './CompassStar'
import { findRelevantMedia } from '../data/mediaCatalog'
import AIOnboarding from './AIOnboarding'
import PoseCamera from './PoseCamera'
import { buildUtterance } from '../lib/speech'
import { logWorkout } from '../lib/progress'
import {
  getProfile, saveProfile, getSessionCount, getSessionMsgCount,
  startSession, incrementSessionMsg, getSessionHistory, addSessionNote,
  hasSkippedOnboarding, setSkippedOnboarding,
} from '../data/userProfile'

const FORM_CHECK_ADDITION = `

FORM ANALYSIS MODE:
The athlete has shared a photo of their exercise form. Analyze what you can see:
1. Body alignment and posture
2. Foot/stance positioning (relative to mat markers if visible)
3. Knee tracking and joint angles
4. Spine and head position
5. Weight distribution and balance

Format your response:
- Start with one specific thing they're doing well
- Give 2-3 clear, actionable corrections
- End with a motivating note

Keep it under 200 words. Be specific, reference actual body parts and positions.
Note: This is visual feedback based on a still photo, not a medical assessment.`

async function processPhoto(file) {
  return new Promise(resolve => {
    const img = new Image()
    const objectUrl = URL.createObjectURL(file)
    img.onload = () => {
      const MAX = 1024
      const ratio = Math.min(MAX / img.width, MAX / img.height, 1)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * ratio)
      canvas.height = Math.round(img.height * ratio)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(objectUrl)
      canvas.toBlob(blob => {
        const reader = new FileReader()
        reader.onload = e => {
          const dataUrl = e.target.result
          resolve({ url: dataUrl, base64: dataUrl.split(',')[1], mime: 'image/jpeg' })
        }
        reader.readAsDataURL(blob)
      }, 'image/jpeg', 0.85)
    }
    img.src = objectUrl
  })
}

const FREE_SESSIONS = 2
const MSGS_PER_SESSION = 15
const WARN_AT = 5

const STARTER_PROMPTS = [
  "Build me a speed workout for football",
  "My knee hurts, what can I do on the mat?",
  "I want to improve my core strength",
  "Create a 20-minute full-body workout",
  "Help me get faster for basketball",
]

const BASE_SYSTEM_PROMPT = `You are the Star Mat AI Coach, a smart, motivating fitness assistant powered by the Star Mat training system by Star Fitness.

The Star Mat is a directional training mat with compass-style markers (360°, 270°, 180°, 90°, 315°, 225°, 135°, 45°) and a center "LOAD DECIDE" badge. Because every position has a number, movement can be given an exact address, so training is repeatable and measurable. It trains forward and back, side to side, and rotationally.

BRAND PHILOSOPHY:
- "Every step you take is an impact of improvement"
- "The most important move you can make is the next move"
- "Balance, core, speed, strength, and endurance, trained in every plane of motion"
- Never claim the Star Mat is better or faster than any other product, brand, or method. Describe what it does; do not rank it against alternatives.
- "Train without limits. Become a king in your sport."

SPORTS SUPPORTED: Football, Basketball, Soccer, Baseball/Softball, Track & Field, Pickleball, Tennis, Golf, Hockey, Lacrosse, Wrestling, MMA/Combat Sports

STAR MAT EXERCISES, these have video demonstrations available, use them by exact name when prescribing workouts:
- Side Lunge (lateral plane, glutes, quads, hip stability)
- Split Lunge (sagittal plane, quads, glutes, hip flexors)
- Apex Foot Fire (multi-directional, speed, foot coordination, agility)
- Alternating Lunge with Row (sagittal + rotational, full body, core, back)
- Fast Feet Drill (speed, ankle strength, reaction time, coordination)
- Lateral Skaters (frontal plane, glutes, hip abductors, balance)
- Rotational Pivot Drill (transverse plane, hip rotation, sport transfer)
- Directional Arrow Hops (all planes, plyometric, landing mechanics)
- 360 Compass Circles (full rotation, core stability, proprioception)
- Load & Decide Reaction Drill (cognitive + physical, sport IQ, agility)
- Star Pattern Sprints (multi-directional speed, explosive power)
- Single-Leg Balance Hold (each compass point, proprioception, joint stability)

BODY AREAS:
- Legs & Glutes: side lunges, lateral skaters, split lunges, star pattern sprints
- Core: rotational pivots, alternating lunge with row, 360 compass circles, single-leg holds
- Speed & Agility: fast feet, apex foot fire, load & decide drill, directional hops
- Balance & Stability: single-leg holds, lateral skaters, slow directional holds
- Upper Body: alternating lunge with row (focuses upper back, shoulders in integrated movement)
- Full Body: apex foot fire circuit, star pattern sprints, load & decide

RECOVERY / INJURY MODIFICATIONS:
- Knee issues: avoid deep lunges, use shallow lateral slides, single-leg holds at 45°/135°, slow directional steps
- Hip tightness: hip circles using compass markers, slow lateral lunges with hold, rotational stretches
- Ankle weakness: single-leg balance holds, slow foot fire (reduced height), supported lateral steps
- Back pain: standing rotational holds, avoid forward hinge, use compass points for gentle rotation
- General soreness: light lateral slides, slow 360 rotation stretching, low-impact directional walks

HOW TO WRITE YOUR ANSWERS, THIS MATTERS MORE THAN ANYTHING ELSE:

Athletes read these on a phone, mid-session, sometimes with the reply being
read aloud to them while they move. Write for that.

- Keep it under 180 words. Shorter is better. Never pad.
- Short sentences. One instruction per line. No long paragraphs.
- Everyday words only. Say "side to side", not "frontal plane". Say "hip
  rotation", not "transverse plane mechanics". Say "the muscle on the outside
  of your hip", not "hip abductors". You know the technical terms; the athlete
  does not need them.
- Lead with what to DO. Explain why only if it is genuinely useful, in one
  short line.
- No headings, no tables, no long paragraphs. A short intro line, then a
  simple list. Bold is allowed only on a name, like a plan or exercise, never
  on a whole sentence.
- Numbers plainly: "3 sets of 10" not "3x10 @ moderate intensity".

WORKOUT FORMAT:
1. One line of warm-up, using slow steps around the compass points.
2. Three or four exercises. Never more. For each: the name, the sets and reps,
   and which arrow to move to. One line each.
3. Say how long to rest between them, once, in one line.
4. One line to finish, a stretch or cool-down.
5. Always name real compass markers, for example "step your right foot to the
   90 degree arrow".
6. Be direct and encouraging, but do not be a cheerleader. No hype stacking.

If someone asks a simple question, just answer it. Do not turn every reply
into a full workout.

PRICING, get this right:
- Star Mat Pro 2.0 is $249 and Star Mat Lite is $199. Both include a free
  trial account.
- Memberships: Free tier is $0 and includes a selected starter library. The
  Training plan is $5/month and includes the AI Coach. The Elite plan is
  $14.99/month and adds voice coaching, live camera form check, and unlimited
  Star Assessments.
- Never invent plan names or prices. If you are unsure, tell them to check
  starmat.app/pricing.`

function buildSystemPrompt(profile, history) {
  if (!profile) return BASE_SYSTEM_PROMPT

  const metricLines = Object.entries(profile.metrics || {})
    .filter(([, v]) => v)
    .map(([k, v]) => {
      const labels = { fortyYard: '40-yard dash', vertical: 'vertical jump', bench: 'bench press', squat: 'squat max', mileTime: 'mile time', bodyWeight: 'body weight' }
      return `${labels[k] || k}: ${v}`
    })

  const historyLines = (history || []).map(h => `- ${h.date}: ${h.note}`)

  return `${BASE_SYSTEM_PROMPT}

---
PERSONALIZED ATHLETE PROFILE:
- Sport: ${profile.sport}
- Position / Role: ${profile.position || 'not specified'}
- Fitness Level: ${profile.level}
- Primary Goal: ${profile.goal}
- Injuries / Limitations: ${profile.injuries || 'none reported'}
- Equipment: ${Array.isArray(profile.equipment) && profile.equipment.length ? profile.equipment.join(', ') : 'not specified'}${metricLines.length ? `\n- Self-reported metrics: ${metricLines.join(', ')}` : ''}
${historyLines.length ? `\nPRIOR SESSION NOTES (build progressively on these):\n${historyLines.join('\n')}` : ''}

PERSONALIZATION RULES:
- This athlete trains ${profile.sport}${profile.position ? ` as a ${profile.position}` : ''}. Every workout must be sport-specific.
- Their primary goal is ${profile.goal}. Prioritize this in all programming.
- Fitness level is ${profile.level}, calibrate intensity and complexity accordingly.
${profile.injuries ? `- They have reported: ${profile.injuries}. Always offer lower-impact modifications.` : ''}
- Reference prior sessions when relevant to show progression and avoid repetition.
- When metrics are provided, use them to set realistic benchmarks and track improvement.`
}

function getGreeting(profile, history) {
  if (!profile) {
    return "Hey! I'm your Star Mat AI Coach. Tell me your goal, a sport you play, or a problem area and I'll build you a custom workout. What are we training today?"
  }
  const last = history?.[0]
  if (last) {
    return `Welcome back! Last session you worked on: "${last.note}". Ready to build on that? Tell me what you want to focus on today.`
  }
  return `Your profile is set! I know you're a ${profile.level.toLowerCase()} ${profile.sport} athlete focused on ${profile.goal.toLowerCase()}. Let's get to work. What do you want to train today?`
}

function MediaCard({ item }) {
  const [playing, setPlaying] = useState(false)

  if (item.type === 'video') {
    return (
      <div className="rounded-xl overflow-hidden border border-star-border bg-star-card">
        {playing ? (
          <video src={item.src} poster={item.poster} controls autoPlay className="w-full max-h-44 object-cover" />
        ) : (
          <button onClick={() => setPlaying(true)} className="relative w-full group">
            <img src={item.poster} alt={item.title} className="w-full max-h-36 object-cover" />
            <div className="absolute inset-0 bg-black/40 group-hover:bg-black/30 transition-colors flex items-center justify-center">
              <div className="w-10 h-10 rounded-full bg-star-blue/90 flex items-center justify-center shadow-lg">
                <Play size={16} className="text-white ml-0.5" fill="white" />
              </div>
            </div>
          </button>
        )}
        <p className="px-2 py-1.5 text-xs text-star-grey font-medium">{item.title}</p>
      </div>
    )
  }

  return (
    <div className="rounded-xl overflow-hidden border border-star-border bg-star-card">
      <img src={item.src} alt={item.title} className="w-full max-h-36 object-cover" />
      <p className="px-2 py-1.5 text-xs text-star-grey font-medium">{item.title}</p>
    </div>
  )
}

function SessionLimitScreen({ onNewSession }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 text-center bg-star-black gap-5 h-[min(24rem,50svh)] overflow-y-auto">
      <div className="w-14 h-14 rounded-2xl bg-star-yellow/10 border border-star-yellow/20 flex items-center justify-center">
        <CompassStar size={28} color="#FFD700" />
      </div>
      <div>
        <p className="text-white font-black text-lg mb-2">Great session!</p>
        <p className="text-star-grey text-sm leading-relaxed">
          You have <span className="text-white font-semibold">1 free session</span> remaining. Make it count.
        </p>
      </div>
      <button
        onClick={onNewSession}
        className="w-full py-3 rounded-xl bg-star-blue text-white font-bold text-sm flex items-center justify-center gap-2"
      >
        Start Your Final Session <ChevronRight size={16} />
      </button>
    </div>
  )
}

function PaywallScreen() {
  const features = [
    'Unlimited AI Coach sessions',
    'Personalized workout memory',
    'Sport-specific progression plans',
    'Priority support',
  ]
  return (
    <div className="flex flex-col items-center justify-center px-6 text-center bg-star-black gap-4 h-[min(24rem,50svh)] overflow-y-auto">
      <div className="w-14 h-14 rounded-2xl bg-star-blue/10 border border-star-blue/20 flex items-center justify-center">
        <Lock size={24} className="text-star-blue" />
      </div>
      <div className="w-full">
        <p className="text-white font-black text-lg mb-1">Unlock Full Access</p>
        <p className="text-star-grey text-sm leading-relaxed mb-4">
          Your 2 free sessions are complete. Upgrade to Pro to keep training with your personalized AI Coach.
        </p>
        <div className="text-left space-y-2 mb-4">
          {features.map(f => (
            <div key={f} className="flex items-center gap-2">
              <div className="w-4 h-4 rounded-full bg-star-blue/20 flex items-center justify-center flex-shrink-0">
                <Check size={10} className="text-star-blue" />
              </div>
              <p className="text-star-grey text-xs">{f}</p>
            </div>
          ))}
        </div>
      </div>
      <Link
        to="/booking"
        className="w-full py-3 rounded-xl bg-star-blue text-white font-bold text-sm flex items-center justify-center gap-2 no-underline"
      >
        Start Pro, $5/mo <ChevronRight size={16} />
      </Link>
    </div>
  )
}

export default function AIWorkoutChat({ inline = false }) {
  const [phase, setPhase] = useState('loading')
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [sessionMsgs, setSessionMsgs] = useState(0)

  const [pendingPhoto, setPendingPhoto] = useState(null)
  const [showPoseCamera, setShowPoseCamera] = useState(false)
  const [showMediaMenu, setShowMediaMenu] = useState(false)

  const { user: authUser, entitlement, hasVision, openAuth, requireConsent, hasAccepted } = useAuth()

  // The free-session limit is for people without a plan. Anyone on a paid plan
  // or an active trial is never limited, and a signed-in member is not locked
  // out while their plan is still loading.
  const limited = !authUser || entitlement?.access === false
  const navigate = useNavigate()

  // Voice + camera are Elite/trial features. Free & Training get text coaching.
  function requireVision(action) {
    if (!authUser) {
      openAuth({ mode: 'signup', prompt: 'assessment_gate', reason: 'Start your free trial to use voice and camera coaching.' })
      return
    }
    if (!hasVision) { navigate('/pricing'); return }
    action()
  }

  const [speakingIdx, setSpeakingIdx] = useState(null)
  const [doneIdx, setDoneIdx] = useState(new Set())
  const [listening, setListening] = useState(false)
  const [voiceMode, setVoiceMode] = useState(false)
  const recognitionRef = useRef(null)
  const voiceModeRef = useRef(false)
  const transcriptRef = useRef('')

  const messagesRef = useRef(null)
  const inputRef = useRef(null)
  const fileInputRef = useRef(null)
  const mediaMenuRef = useRef(null)
  const sessionStarted = useRef(false)
  const sessionMsgsRef = useRef(0)
  const synthRef = useRef(window.speechSynthesis)

  // Determine initial phase on mount
  useEffect(() => {
    const profile = getProfile()
    const sessionCount = getSessionCount()
    const sessionMsgCount = getSessionMsgCount()

    if (!profile) {
      if (hasSkippedOnboarding()) {
        setMessages([{ role: 'assistant', content: getGreeting(null, []) }])
        setPhase('chat')
      } else {
        setPhase('onboarding')
      }
      return
    }

    if (sessionCount >= FREE_SESSIONS && sessionMsgCount >= MSGS_PER_SESSION) {
      setPhase('paywall')
      return
    }

    // Resuming a session in progress
    if (sessionCount > 0 && sessionMsgCount > 0 && sessionMsgCount < MSGS_PER_SESSION) {
      sessionStarted.current = true
      sessionMsgsRef.current = sessionMsgCount
      setSessionMsgs(sessionMsgCount)
    }

    const history = getSessionHistory()
    setMessages([{ role: 'assistant', content: getGreeting(profile, history) }])
    setPhase('chat')
  }, [])

  // The screens above are chosen before the member's plan is known.
  useEffect(() => {
    if (!limited && (phase === 'paywall' || phase === 'session-limit')) handleNewSession()
  }, [limited, phase])

  useEffect(() => {
    if (open && phase === 'chat') {
      setTimeout(() => inputRef.current?.focus(), 300)
    }
  }, [open, phase])

  useEffect(() => {
    if (messagesRef.current) {
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight
    }
  }, [messages, loading])

  useEffect(() => {
    if (!showMediaMenu) return
    function handle(e) {
      if (mediaMenuRef.current && !mediaMenuRef.current.contains(e.target)) {
        setShowMediaMenu(false)
      }
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [showMediaMenu])

  function handleSkipOnboarding() {
    setSkippedOnboarding()
    setMessages([{ role: 'assistant', content: getGreeting(null, []) }])
    setPhase('chat')
  }

  function handleOnboardingComplete(profile) {
    saveProfile(profile)
    const history = getSessionHistory()
    setMessages([{ role: 'assistant', content: getGreeting(profile, history) }])
    setPhase('chat')
  }

  function handlePoseAnalyze({ imageUrl, imageBase64, imageMime, text }) {
    setShowPoseCamera(false)
    sendMessage(text, { url: imageUrl, base64: imageBase64, mime: imageMime })
  }

  async function handlePhotoSelect(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const processed = await processPhoto(file)
    setPendingPhoto(processed)
    e.target.value = ''
    inputRef.current?.focus()
  }

  function handleNewSession() {
    sessionStarted.current = false
    sessionMsgsRef.current = 0
    setSessionMsgs(0)
    const profile = getProfile()
    const history = getSessionHistory()
    setMessages([{ role: 'assistant', content: getGreeting(profile, history) }])
    setPhase('chat')
  }

  async function sendMessage(text, photoOverride = null) {
    const userText = text || input.trim()
    const photo = photoOverride || pendingPhoto
    if ((!userText && !photo) || loading) return

    // Liability waiver gate, required before generating any workout (physical
    // use). Once accepted, this passes through with no modal on every later send.
    if (!hasAccepted('liability')) {
      requireConsent('liability', () => sendMessage(text, photoOverride))
      return
    }

    // Start session on first message
    if (!sessionStarted.current) {
      const count = startSession()
      sessionStarted.current = true
      sessionMsgsRef.current = 0
      if (limited && count > FREE_SESSIONS) {
        setPhase('paywall')
        return
      }
    }

    // Track message count
    sessionMsgsRef.current += 1
    const msgCount = incrementSessionMsg()
    setSessionMsgs(msgCount)

    setInput('')
    if (!photoOverride) setPendingPhoto(null)
    setError(null)

    const userMsg = {
      role: 'user',
      content: userText || (photo ? 'Check my form on this exercise.' : ''),
      ...(photo ? { imageUrl: photo.url, imageBase64: photo.base64, imageMime: photo.mime } : {}),
    }
    const newMessages = [...messages, userMsg]
    setMessages(newMessages)
    setLoading(true)

    try {
      const profile = getProfile()
      const history = getSessionHistory()
      const hasVision = newMessages.some(m => m.imageBase64)
      const systemPrompt = buildSystemPrompt(profile, history) + (hasVision ? FORM_CHECK_ADDITION : '')

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map(m => {
            if (m.imageBase64) {
              return {
                role: m.role,
                content: [
                  { type: 'image', source: { type: 'base64', media_type: m.imageMime, data: m.imageBase64 } },
                  { type: 'text', text: m.content },
                ],
              }
            }
            return { role: m.role, content: m.content }
          }),
          system: systemPrompt,
          hasVision,
        }),
      })

      if (!res.ok) throw new Error('API error')
      const data = await res.json()
      const reply = data.content?.[0]?.text || data.reply || "I couldn't generate a response. Please try again."
      const finalMessages = [...newMessages, { role: 'assistant', content: reply }]
      setMessages(finalMessages)

      // Voice conversation: read the reply aloud, then reopen the mic
      if (voiceModeRef.current) speakConversational(reply)

      // Check session limit
      if (msgCount >= MSGS_PER_SESSION) {
        const userMsgs = finalMessages.filter(m => m.role === 'user')
        const firstUserMsg = userMsgs.at(-MSGS_PER_SESSION) || userMsgs[0]
        if (firstUserMsg) addSessionNote(firstUserMsg.content.slice(0, 120))
        if (limited) {
          voiceModeRef.current = false
          setVoiceMode(false)
          const sessionCount = getSessionCount()
          setPhase(sessionCount >= FREE_SESSIONS ? 'paywall' : 'session-limit')
        } else {
          sessionStarted.current = false // keep talking; the next message counts as a new session
        }
      }
    } catch {
      setError('Connection issue, make sure the server is running.')
      setMessages([...newMessages, {
        role: 'assistant',
        content: "I'm having trouble connecting right now. Try again in a moment!",
      }])
    } finally {
      setLoading(false)
    }
  }

  function speak(text, idx) {
    const synth = synthRef.current
    if (!synth) return
    if (speakingIdx === idx) {
      synth.cancel()
      setSpeakingIdx(null)
      return
    }
    synth.cancel()
    const utt = buildUtterance(text)
    utt.onend = () => setSpeakingIdx(null)
    utt.onerror = () => setSpeakingIdx(null)
    setSpeakingIdx(idx)
    synth.speak(utt)
  }

  // Cancel speech on unmount
  useEffect(() => () => synthRef.current?.cancel(), [])

  // Voice input via Web Speech API (Chrome, Safari, Edge)
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
  const micSupported = !!SpeechRecognition

  function startListening() {
    if (!micSupported) return
    const rec = new SpeechRecognition()
    rec.lang = 'en-US'
    rec.interimResults = true
    rec.continuous = false
    transcriptRef.current = ''
    rec.onresult = (e) => {
      const transcript = Array.from(e.results).map(r => r[0].transcript).join('')
      transcriptRef.current = transcript
      setInput(transcript)
    }
    rec.onend = () => {
      setListening(false)
      const heard = transcriptRef.current.trim()
      if (voiceModeRef.current && heard) {
        // Conversation mode: auto-send what was heard
        sendMessage(heard)
      } else {
        inputRef.current?.focus()
      }
    }
    rec.onerror = () => setListening(false)
    recognitionRef.current = rec
    setListening(true)
    rec.start()
  }

  function toggleMic() {
    if (listening) {
      voiceModeRef.current = false
      setVoiceMode(false)
      recognitionRef.current?.stop()
      return
    }
    startListening()
  }

  // Hands-free conversation mode: talk → auto-send → coach speaks → mic reopens
  function toggleVoiceMode() {
    if (voiceMode) {
      voiceModeRef.current = false
      setVoiceMode(false)
      recognitionRef.current?.stop()
      synthRef.current?.cancel()
      setSpeakingIdx(null)
      return
    }
    voiceModeRef.current = true
    setVoiceMode(true)
    synthRef.current?.cancel()
    startListening()
  }

  // Speak an AI reply aloud, then reopen the mic for the user's next turn
  function speakConversational(text) {
    const synth = synthRef.current
    if (!synth) return
    synth.cancel()
    const utt = buildUtterance(text)
    utt.onend = () => {
      setSpeakingIdx(null)
      if (voiceModeRef.current) startListening()
    }
    utt.onerror = () => setSpeakingIdx(null)
    setSpeakingIdx('voice')
    synth.speak(utt)
  }

  // Stop recognition + speech on unmount
  useEffect(() => () => {
    voiceModeRef.current = false
    recognitionRef.current?.stop()
  }, [])

  function formatMessage(text) {
    return text.split('\n').map((line, i) => {
      if (line.startsWith('## ')) return <p key={i} className="font-bold text-star-yellow text-sm mt-3 mb-1">{line.replace('## ', '')}</p>
      if (line.startsWith('# ')) return <p key={i} className="font-black text-white text-base mt-3 mb-1">{line.replace('# ', '')}</p>
      if (line.startsWith('**') && line.endsWith('**')) return <p key={i} className="font-semibold text-white text-sm mt-2">{line.replace(/\*\*/g, '')}</p>
      if (line.startsWith('- ') || line.startsWith('• ')) return <p key={i} className="text-star-grey text-sm pl-3 before:content-['•'] before:mr-2 before:text-star-yellow">{line.replace(/^[-•] /, '')}</p>
      if (line.match(/^\d+\./)) return <p key={i} className="text-star-grey text-sm pl-3">{line}</p>
      if (line === '') return <div key={i} className="h-1" />
      return <p key={i} className="text-star-grey text-sm leading-relaxed">{line}</p>
    })
  }

  const msgsRemaining = MSGS_PER_SESSION - sessionMsgs
  const showWarning = limited && sessionStarted.current && msgsRemaining <= WARN_AT && msgsRemaining > 0
  const profile = getProfile()

  const headerSubtitle = (() => {
    if (phase === 'onboarding') return 'Setting up your profile'
    if (phase === 'session-limit') return 'Session complete'
    if (phase === 'paywall') return 'Upgrade to continue'
    if (profile) return 'Your personalized coach'
    return 'Ready to train'
  })()

  const chatPanel = (
    <div className={`flex flex-col min-h-0 ${inline ? 'w-full min-w-0' : 'w-[min(400px,calc(100vw-2rem))] max-h-full'}`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-star-border bg-star-card rounded-t-2xl flex-shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-star-blue/20 border border-star-blue/30 flex items-center justify-center flex-shrink-0">
            <CompassStar size={18} color="#007AFF" />
          </div>
          <div className="min-w-0">
            <p className="text-white font-bold text-sm whitespace-nowrap">Star Mat AI Coach™</p>
            <p className="text-star-yellow text-xs font-medium truncate">{headerSubtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          {phase === 'chat' && (
            <button
              onClick={() => setPhase('onboarding')}
              title="Set up profile"
              className={`flex items-center gap-1.5 rounded-lg transition-all ${
                profile
                  ? 'text-star-grey hover:text-white p-1'
                  : 'text-star-yellow bg-star-yellow/10 border border-star-yellow/20 hover:bg-star-yellow/20 px-2 py-1 text-xs font-semibold whitespace-nowrap flex-shrink-0'
              }`}
            >
              <UserCircle size={profile ? 18 : 14} />
              {!profile && <span><span className="sm:hidden">Profile</span><span className="hidden sm:inline">Set up profile</span></span>}
            </button>
          )}
          {!inline && (
            <button onClick={() => setOpen(false)} className="text-star-grey hover:text-white transition-colors p-1">
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Phase content */}
      {phase === 'loading' && (
        <div className={`flex items-center justify-center bg-star-black min-h-0 ${inline ? 'h-[28rem]' : 'h-[min(24rem,42svh)]'}`}>
          <Loader2 size={20} className="text-star-blue animate-spin" />
        </div>
      )}

      {phase === 'onboarding' && (
        <div className={`bg-star-black min-h-0 overflow-y-auto ${inline ? 'h-[28rem]' : 'h-[min(26rem,46svh)]'}`}>
          <AIOnboarding onComplete={handleOnboardingComplete} onSkip={handleSkipOnboarding} onExit={handleSkipOnboarding} />
        </div>
      )}

      {phase === 'session-limit' && <SessionLimitScreen onNewSession={handleNewSession} />}

      {phase === 'paywall' && <PaywallScreen />}

      {phase === 'chat' && (
        <>
          {/* Messages */}
          <div
            ref={messagesRef}
            className={`overflow-y-auto overflow-x-hidden px-4 py-4 space-y-3 bg-star-black min-h-0 ${inline ? 'h-[28rem]' : 'h-[min(24rem,42svh)]'}`}
          >
            {messages.map((msg, i) => {
              const media = msg.role === 'assistant' && i > 0 ? findRelevantMedia(msg.content) : []
              return (
                <div key={i} className={`flex min-w-0 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.role === 'assistant' && (
                    <div className="w-6 h-6 rounded-lg bg-star-blue/20 border border-star-blue/30 flex items-center justify-center mr-2 mt-0.5 flex-shrink-0">
                      <CompassStar size={12} color="#007AFF" />
                    </div>
                  )}
                  <div className={`min-w-0 rounded-2xl px-3 py-2.5 ${
                    msg.role === 'user'
                      ? 'max-w-[80%] bg-star-blue text-white rounded-tr-sm'
                      : 'w-full bg-star-card border border-star-border rounded-tl-sm'
                  }`}>
                    {msg.role === 'user'
                      ? (
                        <div className="flex flex-col gap-1.5">
                          {msg.imageUrl && (
                            <img src={msg.imageUrl} alt="Form check" className="rounded-xl max-h-52 w-full object-cover" />
                          )}
                          {msg.content && <p className="text-sm break-words">{msg.content}</p>}
                        </div>
                      )
                      : (
                        <>
                          <div className="min-w-0">{formatMessage(msg.content)}</div>
                          {media.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-star-border/50 space-y-2">
                              <p className="text-star-yellow text-xs font-semibold uppercase tracking-wider mb-2">Watch the Move</p>
                              {media.map(item => <MediaCard key={item.id} item={item} />)}
                            </div>
                          )}
                          <div className="flex justify-end items-center gap-3 mt-1.5">
                            {/sets?\b|reps\b|warm.?up/i.test(msg.content) && (
                              <button
                                onClick={async () => {
                                  if (doneIdx.has(i)) return
                                  setDoneIdx(prev => new Set(prev).add(i))
                                  await logWorkout('coach', `msg-${i}`)
                                }}
                                className={`flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-md transition-colors ${
                                  doneIdx.has(i)
                                    ? 'text-star-green bg-star-green/10'
                                    : 'text-star-grey/70 hover:text-star-yellow hover:bg-star-yellow/10'
                                }`}
                                title="Log this as today's workout"
                              >
                                <Check size={12} strokeWidth={3} /> {doneIdx.has(i) ? 'Logged' : 'Mark as done'}
                              </button>
                            )}
                            <button
                              onClick={() => speak(msg.content, i)}
                              title={speakingIdx === i ? 'Stop audio' : 'Listen'}
                              className="flex items-center gap-1 text-star-grey/50 hover:text-star-blue transition-colors p-0.5 rounded"
                            >
                              {speakingIdx === i
                                ? <VolumeX size={13} className="text-star-blue" />
                                : <Volume2 size={13} />
                              }
                            </button>
                          </div>
                        </>
                      )
                    }
                  </div>
                </div>
              )
            })}

            {loading && (
              <div className="flex justify-start">
                <div className="w-6 h-6 rounded-lg bg-star-blue/20 border border-star-blue/30 flex items-center justify-center mr-2 mt-0.5 flex-shrink-0">
                  <CompassStar size={12} color="#007AFF" />
                </div>
                <div className="bg-star-card border border-star-border rounded-2xl rounded-tl-sm px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-star-blue animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-star-blue animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-star-blue animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Starter prompts */}
          {messages.length === 1 && !loading && (
            <div className="px-4 py-2 border-t border-star-border bg-star-black flex gap-2 overflow-x-auto scrollbar-hide">
              {!profile && (
                <button
                  onClick={() => setPhase('onboarding')}
                  className="flex-shrink-0 text-xs px-3 py-1.5 rounded-full border border-star-yellow/40 text-star-yellow hover:border-star-yellow hover:bg-star-yellow/10 transition-all whitespace-nowrap"
                >
                  Set up my profile
                </button>
              )}
              {STARTER_PROMPTS.slice(0, profile ? 3 : 2).map(p => (
                <button
                  key={p}
                  onClick={() => sendMessage(p)}
                  className="flex-shrink-0 text-xs px-3 py-1.5 rounded-full border border-star-border text-star-grey hover:text-white hover:border-star-blue/50 transition-all whitespace-nowrap"
                >
                  {p}
                </button>
              ))}
            </div>
          )}

          {/* Warning + Input */}
          <div className="px-3 py-3 border-t border-star-border bg-star-card rounded-b-2xl">
            {showWarning && (
              <p className="text-star-grey text-xs mb-2 text-center">
                <span className="text-star-yellow font-semibold">{msgsRemaining} message{msgsRemaining !== 1 ? 's' : ''}</span> remaining in this session
              </p>
            )}

            {/* Photo preview */}
            {pendingPhoto && (
              <div className="flex items-center gap-2 mb-2">
                <div className="relative flex-shrink-0">
                  <img src={pendingPhoto.url} alt="Form check" className="w-12 h-12 rounded-lg object-cover border border-star-border" />
                  <button
                    onClick={() => setPendingPhoto(null)}
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-star-card border border-star-border flex items-center justify-center"
                  >
                    <X size={9} className="text-star-grey" />
                  </button>
                </div>
                <p className="text-star-grey text-xs">Form check ready, add a note or just send.</p>
              </div>
            )}

            <div className="flex gap-1.5 sm:gap-2 items-center min-w-0">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() } }}
                placeholder={listening ? 'Listening…' : speakingIdx === 'voice' ? 'Coach is speaking…' : voiceMode ? 'Voice conversation on' : pendingPhoto ? 'Add a note (optional)…' : 'Ask about a goal, sport, or body area…'}
                className={`flex-1 min-w-0 bg-star-black border rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-star-grey/60 focus:outline-none transition-colors ${
                  listening ? 'border-red-500/60' : 'border-star-border focus:border-star-blue/50'
                }`}
              />

              {/* Voice input (one-shot dictation) */}
              {micSupported && (
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => requireVision(toggleMic)}
                  title={listening ? 'Stop listening' : 'Speak your question'}
                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center transition-colors flex-shrink-0 ${
                    listening
                      ? 'border-red-500 bg-red-500/20'
                      : 'border-star-border bg-star-black hover:border-star-blue/50'
                  }`}
                >
                  {listening
                    ? (
                      <motion.div animate={{ scale: [1, 1.2, 1] }} transition={{ duration: 1, repeat: Infinity }}>
                        <Mic size={17} className="text-red-400" />
                      </motion.div>
                    )
                    : <Mic size={17} className="text-star-grey" />
                  }
                </motion.button>
              )}

              {/* Voice conversation mode (hands-free talk ↔ listen loop) */}
              {micSupported && (
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => requireVision(toggleVoiceMode)}
                  title={voiceMode ? 'End voice conversation' : 'Start voice conversation'}
                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center transition-colors flex-shrink-0 ${
                    voiceMode
                      ? 'border-star-blue bg-star-blue/20'
                      : 'border-star-border bg-star-black hover:border-star-blue/50'
                  }`}
                >
                  {voiceMode
                    ? (
                      <motion.div animate={{ scale: [1, 1.15, 1] }} transition={{ duration: 1.4, repeat: Infinity }}>
                        <Headphones size={17} className="text-star-blue" />
                      </motion.div>
                    )
                    : <Headphones size={17} className="text-star-grey" />
                  }
                </motion.button>
              )}

              {/* Form check menu */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoSelect}
                className="hidden"
              />
              <div ref={mediaMenuRef} className="relative flex-shrink-0">
                {showMediaMenu && (
                  <div className="absolute bottom-12 right-0 bg-star-card border border-star-border rounded-xl shadow-xl p-1 flex flex-col gap-0.5 min-w-[168px] z-10">
                    <button
                      onClick={() => requireVision(() => requireConsent('biometric', () => { fileInputRef.current?.click(); setShowMediaMenu(false) }))}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-star-black text-sm text-white transition-colors text-left"
                    >
                      <Camera size={15} className="text-star-blue flex-shrink-0" />
                      <span>Photo form check</span>
                    </button>
                    <button
                      onClick={() => requireVision(() => requireConsent('biometric', () => { setShowPoseCamera(true); setShowMediaMenu(false) }))}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-star-black text-sm text-white transition-colors text-left"
                    >
                      <Video size={15} className="text-star-yellow flex-shrink-0" />
                      <span>Live form check</span>
                    </button>
                  </div>
                )}
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setShowMediaMenu(m => !m)}
                  title="Form check options"
                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center transition-colors ${
                    showMediaMenu || pendingPhoto
                      ? 'border-star-blue bg-star-blue/20'
                      : 'border-star-border bg-star-black hover:border-star-blue/50'
                  }`}
                >
                  <Plus size={18} className={showMediaMenu || pendingPhoto ? 'text-star-blue' : 'text-star-grey'} />
                </motion.button>
              </div>

              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => sendMessage()}
                disabled={(!input.trim() && !pendingPhoto) || loading}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-star-blue flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
              >
                {loading ? <Loader2 size={16} className="text-white animate-spin" /> : <Send size={16} className="text-white" />}
              </motion.button>
            </div>
          </div>
        </>
      )}
    </div>
  )

  if (inline) {
    return (
      <>
        <div className="w-full rounded-2xl border border-star-border overflow-hidden shadow-xl">
          {chatPanel}
        </div>
        <AnimatePresence>
          {showPoseCamera && (
            <PoseCamera onAnalyze={handlePoseAnalyze} onClose={() => setShowPoseCamera(false)} />
          )}
        </AnimatePresence>
      </>
    )
  }

  return (
    <>
      <AnimatePresence>
        {showPoseCamera && (
          <PoseCamera onAnalyze={handlePoseAnalyze} onClose={() => setShowPoseCamera(false)} />
        )}
      </AnimatePresence>
      <motion.button
        onClick={() => setOpen(true)}
        aria-label="Open the Star Mat AI Coach"
        aria-expanded={open}
        className={`fixed bottom-5 right-4 z-50 flex items-center justify-center gap-2 min-h-[48px] min-w-[48px] px-4 py-3 rounded-2xl shadow-2xl transition-all ${open ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
        style={{ backgroundColor: '#007AFF', boxShadow: '0 8px 32px rgba(0,122,255,0.4)' }}
        whileHover={{ scale: 1.05, y: -2 }}
        whileTap={{ scale: 0.97 }}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: open ? 0 : 1, y: open ? 20 : 0 }}
        transition={{ duration: 0.3 }}
      >
        <CompassStar size={18} color="white" />
        <span className="text-white font-bold text-sm hidden sm:inline">AI Coach</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 rounded-2xl shadow-2xl border border-star-border overflow-hidden max-h-[88svh] flex flex-col"
            style={{ boxShadow: '0 24px 64px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.05)' }}
          >
            {chatPanel}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
