import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '../Services/firebase'


//This stops logged-in users from going back to Login or Signup.
export default function PublicRoute({ children }) {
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

  return user ? <Navigate to="/home" /> : children
}