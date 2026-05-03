import { useEffect, useMemo, useState } from 'react'
import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore'
import { useNavigate } from 'react-router-dom'
import { auth, db } from '../Services/firebase'

export default function MyReservationsPage() {
  const [reservations, setReservations] = useState([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [actionMessage, setActionMessage] = useState('')

  const navigate = useNavigate()

  //checks reserv and expiry status
  const isReservationExpired = (reservationData) => {
    if (!reservationData.expiresAt?.toDate) return false
    return reservationData.expiresAt.toDate() < new Date()
  }

  //expired reservations lose it and book goes back up by 1
  const expireReservationById = async (reservationId) => {
    return runTransaction(db, async (transaction) => {
      const reservationRef = doc(db, 'reservations', reservationId)
      const reservationSnap = await transaction.get(reservationRef)

      if (!reservationSnap.exists()) {
        return false
      }

      const reservationData = reservationSnap.data()

      if (reservationData.status !== 'active') {
        return false
      }

      if (!isReservationExpired(reservationData)) {
        return false
      }

      const bookRef = doc(db, 'books', reservationData.bookId)
      const bookSnap = await transaction.get(bookRef)

      transaction.update(reservationRef, {
        status: 'expired',
        expiredAt: serverTimestamp(),
      })

      if (bookSnap.exists()) {
        const bookData = bookSnap.data()

        transaction.update(bookRef, {
          availableCopies: (bookData.availableCopies || 0) + 1,
        })
      }

      return true
    })
  }

  useEffect(() => {
    //Loads reserves and removes expired ones
    const fetchReservations = async () => {
      try {
        const currentUser = auth.currentUser

        if (!currentUser) {
          setMessage('You must be logged in to view reservations')
          setLoading(false)
          return
        }

        const reservationsRef = collection(db, 'reservations')
        const q = query(
          reservationsRef,
          where('userId', '==', currentUser.uid)
        )

        const initialSnapshot = await getDocs(q)

        const expiredReservations = initialSnapshot.docs.filter((docItem) => {
          const reservationData = docItem.data()
          return reservationData.status === 'active' && isReservationExpired(reservationData)
        })

        if (expiredReservations.length > 0) {
          await Promise.all(
            expiredReservations.map((docItem) => expireReservationById(docItem.id))
          )
        }

        const finalSnapshot = expiredReservations.length > 0
          ? await getDocs(q)
          : initialSnapshot

        const reservationList = await Promise.all(
          finalSnapshot.docs.map(async (docItem) => {
            const reservationData = docItem.data()

            let bookData = null

            if (reservationData.bookId) {
              const bookRef = doc(db, 'books', reservationData.bookId)
              const bookSnap = await getDoc(bookRef)

              if (bookSnap.exists()) {
                bookData = bookSnap.data()
              }
            }

            return {
              id: docItem.id,
              ...reservationData,
              bookTitle: reservationData.bookTitle || bookData?.title || 'Untitled Book',
              coverUrl: bookData?.coverUrl || '',
              author: bookData?.author || '',
              category: bookData?.category || '',
            }
          })
        )

        setReservations(reservationList)
      } catch (error) {
        console.log('Reservation page error:', error)
        setMessage(error.message || 'Failed to load reservations')
      } finally {
        setLoading(false)
      }
    }

    fetchReservations()
  }, [])

  //Sort reservations by newest and active then issued then cancelled
  const sortedReservations = useMemo(() => {
    const statusOrder = {
      active: 0,
      issued: 1,
      expired: 2,
      cancelled: 3,
    }

    return [...reservations].sort((a, b) => {
      const aOrder = statusOrder[a.status] ?? 4
      const bOrder = statusOrder[b.status] ?? 4

      if (aOrder !== bOrder) {
        return aOrder - bOrder
      }

      const aTime = a.reservedAt?.toDate ? a.reservedAt.toDate().getTime() : 0
      const bTime = b.reservedAt?.toDate ? b.reservedAt.toDate().getTime() : 0

      return bTime - aTime
    })
  }, [reservations])

  //cancel ur reserv and increment book back up
  const handleCancelReservation = async (reservation) => {
    try {
      setActionMessage('')

      await runTransaction(db, async (transaction) => {
        const reservationRef = doc(db, 'reservations', reservation.id)
        const bookRef = doc(db, 'books', reservation.bookId)

        const reservationSnap = await transaction.get(reservationRef)
        const bookSnap = await transaction.get(bookRef)

        if (!reservationSnap.exists()) {
          throw new Error('Reservation not found')
        }

        if (!bookSnap.exists()) {
          throw new Error('Book not found')
        }

        const reservationData = reservationSnap.data()
        const bookData = bookSnap.data()

        if (reservationData.status !== 'active') {
          throw new Error('Reservation is no longer active')
        }

        transaction.update(reservationRef, {
          status: 'cancelled',
        })

        transaction.update(bookRef, {
          availableCopies: (bookData.availableCopies || 0) + 1,
        })
      })

      setReservations((prevReservations) =>
        prevReservations.map((item) =>
          item.id === reservation.id
            ? { ...item, status: 'cancelled' }
            : item
        )
      )

      setActionMessage('Reservation cancelled successfully')
    } catch (error) {
      console.log('Cancel reservation error:', error)
      setActionMessage(error.message || 'Failed to cancel reservation')
    }
  }

  const getBadgeStyles = (status) => {
    if (status === 'active') {
      return {
        label: 'Active Reservation',
        backgroundColor: '#dff0d8',
        color: '#2e7d32',
      }
    }

    if (status === 'issued') {
      return {
        label: 'Issued',
        backgroundColor: '#d9edf7',
        color: '#31708f',
      }
    }

    if (status === 'expired') {
      return {
        label: 'Expired',
        backgroundColor: '#f8d7da',
        color: '#a94442',
      }
    }

    if (status === 'cancelled') {
      return {
        label: 'Cancelled',
        backgroundColor: '#ece7dc',
        color: '#666666',
      }
    }

    return {
      label: status || 'Unknown',
      backgroundColor: '#ece7dc',
      color: '#666666',
    }
  }

  const getButtonText = (status) => {
    if (status === 'active') return 'Cancel Reservation'
    if (status === 'issued') return 'Issued'
    if (status === 'expired') return 'Expired'
    if (status === 'cancelled') return 'Cancelled'
    return status || 'Unavailable'
  }

  return (
    <div style={{ padding: '40px', backgroundColor: '#f6f1e8', minHeight: '100vh' }}>
      <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
        <button
          onClick={() => navigate('/home')}
          style={{
            marginBottom: '24px',
            padding: '10px 16px',
            border: 'none',
            borderRadius: '10px',
            backgroundColor: '#2d3b2f',
            color: 'white',
            cursor: 'pointer',
            fontWeight: '600',
          }}
        >
          Back to Home
        </button>

        <div
          style={{
            backgroundColor: '#fffaf2',
            borderRadius: '18px',
            padding: '24px',
            marginBottom: '28px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
            border: '1px solid #eadfcd',
          }}
        >
          <h1 style={{ marginTop: 0, marginBottom: '10px', fontSize: '32px' }}>
            My Reservations
          </h1>
          <p style={{ margin: 0, color: '#5f5a52' }}>
            Active reservations show first. Reservations expire after 48 hours if they are not issued.
          </p>
        </div>

        {loading && <p>Loading reservations...</p>}
        {message && <p>{message}</p>}
        {actionMessage && (
          <p style={{ color: actionMessage.includes('successfully') ? 'green' : 'red' }}>
            {actionMessage}
          </p>
        )}

        {!loading && !message && sortedReservations.length === 0 && (
          <div
            style={{
              backgroundColor: 'white',
              padding: '24px',
              borderRadius: '14px',
              border: '1px solid #ece3d3',
            }}
          >
            <p style={{ margin: 0 }}>You have no reservations yet.</p>
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))',
            gap: '22px',
          }}
        >
          {sortedReservations.map((reservation) => {
            const badgeStyles = getBadgeStyles(reservation.status)

            return (
              <div
                key={reservation.id}
                onClick={() => {
                  if (reservation.bookId) {
                    navigate(`/book/${reservation.bookId}`)
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if ((event.key === 'Enter' || event.key === ' ') && reservation.bookId) {
                    event.preventDefault()
                    navigate(`/book/${reservation.bookId}`)
                  }
                }}
                style={{
                  backgroundColor: 'white',
                  padding: '18px',
                  borderRadius: '16px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                  cursor: reservation.bookId ? 'pointer' : 'default',
                  border: '1px solid #ece3d3',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <div
                  style={{
                    display: 'inline-block',
                    alignSelf: 'flex-start',
                    marginBottom: '12px',
                    padding: '7px 12px',
                    borderRadius: '999px',
                    backgroundColor: badgeStyles.backgroundColor,
                    color: badgeStyles.color,
                    fontSize: '13px',
                    fontWeight: '700',
                  }}
                >
                  {badgeStyles.label}
                </div>

                {reservation.coverUrl ? (
                  <div
                    style={{
                      width: '100%',
                      height: '260px',
                      borderRadius: '12px',
                      marginBottom: '14px',
                      backgroundColor: '#f3eee4',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    <img
                      src={reservation.coverUrl}
                      alt={reservation.bookTitle}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                      }}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      width: '100%',
                      height: '260px',
                      borderRadius: '12px',
                      marginBottom: '14px',
                      backgroundColor: '#e7e0d2',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#666',
                      fontSize: '14px',
                      fontWeight: '600',
                    }}
                  >
                    No Cover Image
                  </div>
                )}

                <h2 style={{ marginTop: 0, marginBottom: '10px', fontSize: '22px' }}>
                  {reservation.bookTitle || 'Untitled Book'}
                </h2>

                {reservation.author && (
                  <p style={{ marginTop: 0, marginBottom: '8px' }}>
                    <strong>Author:</strong> {reservation.author}
                  </p>
                )}

                {reservation.category && (
                  <p style={{ marginTop: 0, marginBottom: '8px' }}>
                    <strong>Category:</strong> {reservation.category}
                  </p>
                )}

                <p style={{ marginTop: 0, marginBottom: '8px' }}>
                  <strong>Status:</strong> {reservation.status || 'Unknown'}
                </p>

                <p style={{ marginTop: 0, marginBottom: '8px', color: '#5f5a52' }}>
                  <strong>Reserved At:</strong>{' '}
                  {reservation.reservedAt?.toDate
                    ? reservation.reservedAt.toDate().toLocaleString()
                    : 'Pending timestamp'}
                </p>

                <p style={{ marginTop: 0, marginBottom: '8px', color: '#5f5a52' }}>
                  <strong>Expires At:</strong>{' '}
                  {reservation.expiresAt?.toDate
                    ? reservation.expiresAt.toDate().toLocaleString()
                    : 'No expiry set'}
                </p>

                {reservation.expiredAt?.toDate && (
                  <p style={{ marginTop: 0, marginBottom: '8px', color: '#5f5a52' }}>
                    <strong>Expired At:</strong> {reservation.expiredAt.toDate().toLocaleString()}
                  </p>
                )}

                <button
                  onClick={(event) => {
                    event.stopPropagation()
                    if (reservation.status === 'active') {
                      handleCancelReservation(reservation)
                    }
                  }}
                  disabled={reservation.status !== 'active'}
                  style={{
                    marginTop: 'auto',
                    padding: '10px 14px',
                    border: 'none',
                    borderRadius: '10px',
                    backgroundColor: reservation.status === 'active' ? '#a94442' : '#999999',
                    color: 'white',
                    cursor: reservation.status === 'active' ? 'pointer' : 'not-allowed',
                    fontWeight: '600',
                  }}
                >
                  {getButtonText(reservation.status)}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}