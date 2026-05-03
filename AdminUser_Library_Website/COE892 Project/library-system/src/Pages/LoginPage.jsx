import { useState } from 'react'
import { signInWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth'
import { Link, useNavigate } from 'react-router-dom'
import { auth } from '../Services/firebase'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const navigate = useNavigate()

  const handleLogin = async (e) => {
    e.preventDefault()

    //if one of the fields empty error catcher
    if (!email || !password) {
      setMessage('Please enter both email and password')
      return
    }

    setLoading(true)
    setMessage('')
//If valid login and go to home, if not valid say why
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password)
      navigate('/home')
    } catch (error) {
      if (error.code === 'auth/invalid-credential') {
        setMessage('Invalid email or password')
      } else if (error.code === 'auth/user-not-found') {
        setMessage('No user found with this email')
      } else if (error.code === 'auth/wrong-password') {
        setMessage('Incorrect password')
      } else {
        setMessage('Login failed. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  //For forget password error
  const handleForgotPassword = async () => {
    if (!email) {
      setMessage('Enter your email first, then click Forgot Password')
      return
    }

    //Password  reset emails if its not valid (it will always send an email even if its not in the db)
    //(Or else people can find out what emails exist or not by the email does not exist message)
    try {
      await sendPasswordResetEmail(auth, email.trim())
      setMessage('Password reset email sent')
    } catch (error) {
      if (error.code === 'auth/invalid-email') {
        setMessage('Please enter a valid email')
      }  else {
        setMessage('Could not send reset email')
      }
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
          <span>Don’t have an account?</span>
          <Link
            to="/signup"
            style={{
              backgroundColor: '#2d3b2f',
              color: '#ffffff',
              padding: '10px 16px',
              borderRadius: '8px',
              textDecoration: 'none',
              fontWeight: '600',
            }}
          >
            Sign Up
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
                📖
              </div>

              <h1
                style={{
                  fontSize: '54px',
                  fontWeight: '700',
                  color: '#1f1f1f',
                  margin: '0 0 8px 0',
                }}
              >
                Log in
              </h1>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '16px',
                color: '#555555',
              }}
            >
              Welcome back! Please sign in to continue.
            </p>
          </div>

          <form
            onSubmit={handleLogin}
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
                Email
              </label>
              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  width: '100%',
                  padding: '15px 16px',
                  border: '1px solid #d9d3c8',
                  borderRadius: '10px',
                  backgroundColor: '#ffffff',
                  fontSize: '15px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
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
                onChange={(e) => setPassword(e.target.value)}
                style={{
                  width: '100%',
                  padding: '15px 16px',
                  border: '1px solid #d9d3c8',
                  borderRadius: '10px',
                  backgroundColor: '#ffffff',
                  fontSize: '15px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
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
              {loading ? 'Logging in...' : 'Login'}
            </button>
          </form>

          <div style={{ textAlign: 'center', marginTop: '18px' }}>
            <button
              type="button"
              onClick={handleForgotPassword}
              style={{
                background: 'none',
                border: 'none',
                color: '#2d3b2f',
                fontSize: '14px',
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              Forgot Password?
            </button>
          </div>

          {message && (
            <p
              style={{
                marginTop: '12px',
                color: message === 'Password reset email sent' ? '#2e7d32' : '#c62828',
                fontSize: '14px',
                textAlign: 'center',
              }}
            >
              {message}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}