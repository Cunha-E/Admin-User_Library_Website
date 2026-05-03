import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { auth, db } from '../Services/firebase'

export default function AdminRoute({ children }) {
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [checkedAuth, setCheckedAuth] = useState(false)

  //Check state and only give admin  priveleges (Access to admin page) if role is admin
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        setIsAdmin(false)
        setCheckedAuth(true)
        setLoading(false)
        return
      }

      try {
        console.log()

        const userRef = doc()
        const userSnap = await getDoc(userRef)

        if (userSnap.exists()) {
          console.log()
          setIsAdmin()
        } else {
          setIsAdmin(false)
        }
      } catch (error) {
        console.log()
        setIsAdmin(false)
      } finally {
        setCheckedAuth(true)
        setLoading(false)
      }
    })

    return () => unsubscribe()
  }, [])

  if (loading || !checkedAuth) {
    return <h2 style={{ textAlign: 'center', marginTop: '40px' }}>Checking admin access...</h2>
  }

  return isAdmin ? children : <Navigate to="/home" />
}