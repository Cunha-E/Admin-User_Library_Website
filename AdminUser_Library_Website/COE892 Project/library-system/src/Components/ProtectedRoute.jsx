import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '../Services/firebase'

//Logged out users cant access anything but the home login page
export default function ProtectedRoute({ children }) {
  const [user, setUser] = useState(undefined)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser)
    })

    return () => unsubscribe()
  }, [])

  if (user === undefined) {
    return <h2 style={{ textAlign: 'center', marginTop: '40px' }}>Loading...</h2>
  }

  return user ? children : <Navigate to="/" />
}