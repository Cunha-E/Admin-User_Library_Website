import { useState } from 'react'
import { createUserWithEmailAndPassword } from 'firebase/auth'
import { doc, setDoc } from 'firebase/firestore'
import { Link, useNavigate } from 'react-router-dom'
import { auth, db } from '../Services/firebase'

export default function SignupPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [generalError, setGeneralError] = useState('')
  const [loading, setLoading] = useState(false)

  const navigate = useNavigate()

  //make sure all fields full
  const validateForm = () => {
    const newErrors = {}

    if (!name.trim()) {
      newErrors.name = 'Full name is required'
    }

    if (!email.trim()) {
      newErrors.email = 'Email is required'
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      newErrors.email = 'Please enter a valid email address'
    }

    if (!password.trim()) {
      newErrors.password = 'Password is required'
    } else if (password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  //Make the person in firebase if there error
  const handleSignup = async (e) => {
    e.preventDefault()
    setGeneralError('')

    if (!validateForm()) return

    setLoading(true)

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password
      )

      await setDoc(doc(db, 'users', userCredential.user.uid), {
        name: name.trim(),
        email: email.trim(),
        role: 'user',
        createdAt: new Date(),
      })

      navigate('/home')
    } catch (error) {
      const firebaseErrors = {}

      if (error.code === 'auth/email-already-in-use') {
        firebaseErrors.email = 'This email is already in use'
      } else if (error.code === 'auth/invalid-email') {
        firebaseErrors.email = 'Please enter a valid email address'
      } else if (error.code === 'auth/weak-password') {
        firebaseErrors.password = 'Password is too weak'
      } else {
        setGeneralError('Something went wrong. Please try again.')
      }

      setErrors(firebaseErrors)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#f6f1e8',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <header
        style={{
          height: '70px',
          backgroundColor: '#ffffff',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '0 40px',
          borderBottom: '1px solid #e7e2d8',
        }}
      >
        <h2
          style={{
            margin: 0,
            fontSize: '22px',
            fontWeight: '700',
            color: '#2d3b2f',
          }}
        >
          COE892 Library
        </h2>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            fontSize: '14px',
            color: '#4b4b4b',
          }}
        >
          <span>Already have an account?</span>
          <Link
            to="/"
            style={{
              backgroundColor: '#2d3b2f',
              color: '#ffffff',
              padding: '10px 16px',
              borderRadius: '8px',
              textDecoration: 'none',
              fontWeight: '600',
            }}
          >
            Log In
          </Link>
        </div>
      </header>

      <div
        style={{
          flex: 1,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '40px 20px',
          backgroundImage: "url('/background1.png')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '430px',
            padding: '20px',
          }}
        >
          <div
            style={{
              textAlign: 'center',
              marginBottom: '26px',
            }}
          >
            <div
              style={{
                transform: 'translateY(-18px)',
              }}
            >
              <div
                style={{
                  fontSize: '42px',
                  color: '#2d3b2f',
                  marginBottom: '8px',
                  lineHeight: 1,
                }}
              >
                📚
              </div>

              <h1
                style={{
                  fontSize: '54px',
                  fontWeight: '700',
                  color: '#1f1f1f',
                  margin: '0 0 8px 0',
                }}
              >
                Sign Up
              </h1>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '16px',
                color: '#555555',
              }}
            >
              Create your account to get started.
            </p>
          </div>

          <form
            onSubmit={handleSignup}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            <div style={{ textAlign: 'left' }}>
              <label
                style={{
                  display: 'block',
                  marginBottom: '8px',
                  fontSize: '15px',
                  color: '#333333',
                  fontWeight: '600',
                }}
              >
                Full Name
              </label>
              <input
                type="text"
                placeholder="Enter your full name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setErrors({ ...errors, name: '' })
                }}
                style={{
                  width: '100%',
                  padding: '15px 16px',
                  border: errors.name ? '1px solid #c62828' : '1px solid #d9d3c8',
                  borderRadius: '10px',
                  backgroundColor: '#ffffff',
                  fontSize: '15px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {errors.name && (
                <p style={{ marginTop: '6px', color: '#c62828', fontSize: '13px' }}>
                  {errors.name}
                </p>
              )}
            </div>

            <div style={{ textAlign: 'left' }}>
              <label
                style={{
                  display: 'block',
                  marginBottom: '8px',
                  fontSize: '15px',
                  color: '#333333',
                  fontWeight: '600',
                }}
              >
                Email
              </label>
              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setErrors({ ...errors, email: '' })
                }}
                style={{
                  width: '100%',
                  padding: '15px 16px',
                  border: errors.email ? '1px solid #c62828' : '1px solid #d9d3c8',
                  borderRadius: '10px',
                  backgroundColor: '#ffffff',
                  fontSize: '15px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {errors.email && (
                <p style={{ marginTop: '6px', color: '#c62828', fontSize: '13px' }}>
                  {errors.email}
                </p>
              )}
            </div>

            <div style={{ textAlign: 'left' }}>
              <label
                style={{
                  display: 'block',
                  marginBottom: '8px',
                  fontSize: '15px',
                  color: '#333333',
                  fontWeight: '600',
                }}
              >
                Password
              </label>
              <input
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setErrors({ ...errors, password: '' })
                }}
                style={{
                  width: '100%',
                  padding: '15px 16px',
                  border: errors.password ? '1px solid #c62828' : '1px solid #d9d3c8',
                  borderRadius: '10px',
                  backgroundColor: '#ffffff',
                  fontSize: '15px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {errors.password && (
                <p style={{ marginTop: '6px', color: '#c62828', fontSize: '13px' }}>
                  {errors.password}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%',
                padding: '15px',
                border: 'none',
                borderRadius: '10px',
                backgroundColor: '#2d3b2f',
                color: '#ffffff',
                fontSize: '18px',
                fontWeight: '600',
                cursor: 'pointer',
                marginTop: '4px',
              }}
            >
              {loading ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>

          {generalError && (
            <p
              style={{
                marginTop: '12px',
                color: '#c62828',
                fontSize: '14px',
                textAlign: 'center',
              }}
            >
              {generalError}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}