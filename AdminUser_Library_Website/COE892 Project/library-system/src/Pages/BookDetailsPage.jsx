import { useEffect, useState } from 'react'
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore'
import { useNavigate, useParams } from 'react-router-dom'
import { auth, db } from '../Services/firebase'

const RESERVATION_EXPIRY_HOURS = 48
const EBOOK_RENTAL_DAYS = 14

export default function BookDetailsPage() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [book, setBook] = useState(null)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [reserveMessage, setReserveMessage] = useState('')
  const [hasReserved, setHasReserved] = useState(false)
  const [hasActiveLoan, setHasActiveLoan] = useState(false)
  const [reserving, setReserving] = useState(false)

  //same thing as admin where it changes the value to a readable label
  const getMaterialTypeLabel = (value) => {
    if (!value) return 'Book'
    return value.charAt(0).toUpperCase() + value.slice(1)
  }

  //Checks reservation date if its past due day
  const isReservationExpired = (reservationData) => {
    if (!reservationData.expiresAt?.toDate) return false
    return reservationData.expiresAt.toDate() < new Date()
  }

  //Marks expired reserv and returns the held copy making the books go up by1 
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

  //Removes expired reseravtions allowing the button to be pressed again to reserve
  const cleanupExpiredReservationsForCurrentUser = async (userId) => {
    const reservationsRef = collection(db, 'reservations')
    const q = query(
      reservationsRef,
      where('bookId', '==', id),
      where('userId', '==', userId),
      where('status', '==', 'active')
    )

    const reservationSnapshot = await getDocs(q)

    const expiredReservations = reservationSnapshot.docs.filter((docItem) =>
      isReservationExpired(docItem.data())
    )

    if (expiredReservations.length === 0) {
      return false
    }

    await Promise.all(
      expiredReservations.map((docItem) => expireReservationById(docItem.id))
    )

    return true
  }

  useEffect(() => {
    // Loads the selected item plus the current user's reservation/loan status
    const fetchBookAndStatus = async () => {
      try {
        const currentUser = auth.currentUser

        const docRef = doc(db, 'books', id)
        const docSnap = await getDoc(docRef)

        if (!docSnap.exists()) {
          setMessage('Book not found')
          setLoading(false)
          return
        }

        const bookData = {
          id: docSnap.id,
          ...docSnap.data(),
        }

        const materialTypeValue = bookData.materialType || 'book'

        if (currentUser && materialTypeValue !== 'ebook') {
          await cleanupExpiredReservationsForCurrentUser(currentUser.uid)
        }

        setBook(bookData)

        if (currentUser) {
          if (materialTypeValue === 'ebook') {
            const loansRef = collection(db, 'loans')
            const loanQuery = query(
              loansRef,
              where('bookId', '==', id),
              where('userId', '==', currentUser.uid),
              where('status', '==', 'active')
            )

            const loanSnapshot = await getDocs(loanQuery)
            setHasActiveLoan(!loanSnapshot.empty)
            setHasReserved(false)
          } else {
            const reservationsRef = collection(db, 'reservations')
            const reservationQuery = query(
              reservationsRef,
              where('bookId', '==', id),
              where('userId', '==', currentUser.uid),
              where('status', '==', 'active')
            )

            const reservationSnapshot = await getDocs(reservationQuery)
            setHasReserved(!reservationSnapshot.empty)
            setHasActiveLoan(false)
          }
        } else {
          setHasReserved(false)
          setHasActiveLoan(false)
        }
      } catch (error) {
        console.log('Book details error:', error)
        setMessage('Failed to load book details')
      } finally {
        setLoading(false)
      }
    }

    fetchBookAndStatus()
  }, [id])

  //Reservation for physical data, makes the date lowers book amount checks if books available, errors incase book is corrupted or missing etc..
  const handleReservePhysical = async () => {
    const currentUser = auth.currentUser

    if (!currentUser) {
      setReserveMessage('You must be logged in to reserve this item')
      return
    }

    if (!book) {
      setReserveMessage('Material data is missing')
      return
    }

    setReserving(true)
    setReserveMessage('')

    try {
      await cleanupExpiredReservationsForCurrentUser(currentUser.uid)

      const bookRef = doc(db, 'books', id)
      const latestBookSnap = await getDoc(bookRef)

      if (!latestBookSnap.exists()) {
        throw new Error('Book not found')
      }

      const latestBookData = {
        id: latestBookSnap.id,
        ...latestBookSnap.data(),
      }

      setBook(latestBookData)

      const reservationsRef = collection(db, 'reservations')
      const existingReservationQuery = query(
        reservationsRef,
        where('bookId', '==', id),
        where('userId', '==', currentUser.uid),
        where('status', '==', 'active')
      )

      const existingReservationSnapshot = await getDocs(existingReservationQuery)

      if (!existingReservationSnapshot.empty) {
        setHasReserved(true)
        throw new Error('You already reserved this item')
      }

      if (latestBookData.availableCopies <= 0) {
        throw new Error('No copies available')
      }

      const expiresAt = new Date()
      expiresAt.setHours(expiresAt.getHours() + RESERVATION_EXPIRY_HOURS)

      await runTransaction(db, async (transaction) => {
        const latestBookRef = doc(db, 'books', id)
        const latestBookTransactionSnap = await transaction.get(latestBookRef)

        if (!latestBookTransactionSnap.exists()) {
          throw new Error('Book not found')
        }

        const latestBookTransactionData = latestBookTransactionSnap.data()

        if (latestBookTransactionData.availableCopies <= 0) {
          throw new Error('No copies available')
        }

        const newReservationRef = doc(collection(db, 'reservations'))

        transaction.set(newReservationRef, {
          userId: currentUser.uid,
          bookId: id,
          bookTitle: latestBookTransactionData.title,
          materialType: latestBookTransactionData.materialType || 'book',
          status: 'active',
          reservedAt: serverTimestamp(),
          expiresAt: Timestamp.fromDate(expiresAt),
        })

        transaction.update(latestBookRef, {
          availableCopies: latestBookTransactionData.availableCopies - 1,
        })
      })

      setHasReserved(true)
      setBook((prevBook) => {
        if (!prevBook) return prevBook

        return {
          ...prevBook,
          availableCopies: latestBookData.availableCopies - 1,
        }
      })
      setReserveMessage('Item reserved successfully')
    } catch (error) {
      console.log('Reserve item error:', error)

      if (error.message === 'No copies available') {
        setReserveMessage('No copies available right now')
      } else if (error.message === 'You already reserved this item') {
        setReserveMessage('You already reserved this item')
      } else if (error.message === 'Book not found') {
        setReserveMessage('Item not found')
      } else {
        setReserveMessage('Failed to reserve item')
      }
    } finally {
      setReserving(false)
    }
  }

  //Rental of Ebook is instant no need for admin to approve, still has a number bc libraries get issued licenses not a here give to everyone for this time period type deal
  const handleRentEbook = async () => {
    const currentUser = auth.currentUser

    if (!currentUser) {
      setReserveMessage('You must be logged in to rent this ebook')
      return
    }

    if (!book) {
      setReserveMessage('Material data is missing')
      return
    }

    setReserving(true)
    setReserveMessage('')

    try {
      const existingLoanQuery = query(
        collection(db, 'loans'),
        where('bookId', '==', id),
        where('userId', '==', currentUser.uid),
        where('status', '==', 'active')
      )

      const existingLoanSnapshot = await getDocs(existingLoanQuery)

      if (!existingLoanSnapshot.empty) {
        setHasActiveLoan(true)
        throw new Error('You already rented this ebook')
      }

      const latestBookRef = doc(db, 'books', id)
      const latestBookSnap = await getDoc(latestBookRef)

      if (!latestBookSnap.exists()) {
        throw new Error('Book not found')
      }

      const latestBookData = {
        id: latestBookSnap.id,
        ...latestBookSnap.data(),
      }

      if ((latestBookData.availableCopies || 0) <= 0) {
        throw new Error('No copies available')
      }

      const dueDate = new Date()
      dueDate.setDate(dueDate.getDate() + EBOOK_RENTAL_DAYS)

      await runTransaction(db, async (transaction) => {
        const transactionBookRef = doc(db, 'books', id)
        const transactionBookSnap = await transaction.get(transactionBookRef)

        if (!transactionBookSnap.exists()) {
          throw new Error('Book not found')
        }

        const transactionBookData = transactionBookSnap.data()

        if ((transactionBookData.availableCopies || 0) <= 0) {
          throw new Error('No copies available')
        }

        const newLoanRef = doc(collection(db, 'loans'))

        transaction.set(newLoanRef, {
          reservationId: '',
          userId: currentUser.uid,
          bookId: id,
          bookTitle: transactionBookData.title,
          materialType: transactionBookData.materialType || 'ebook',
          status: 'active',
          loanedAt: serverTimestamp(),
          dueDate: Timestamp.fromDate(dueDate),
          issuedBy: 'self-service',
          renewCount: 0,
        })

        transaction.update(transactionBookRef, {
          availableCopies: transactionBookData.availableCopies - 1,
        })
      })

      setHasActiveLoan(true)
      setBook((prevBook) => {
        if (!prevBook) return prevBook

        return {
          ...prevBook,
          availableCopies: (prevBook.availableCopies || 0) - 1,
        }
      })
      setReserveMessage('Ebook rented successfully')
    } catch (error) {
      console.log('Rent ebook error:', error)

      if (error.message === 'No copies available') {
        setReserveMessage('No copies available right now')
      } else if (error.message === 'You already rented this ebook') {
        setReserveMessage('You already rented this ebook')
      } else if (error.message === 'Book not found') {
        setReserveMessage('Ebook not found')
      } else {
        setReserveMessage('Failed to rent ebook')
      }
    } finally {
      setReserving(false)
    }
  }

  if (loading) {
    return (
      <div style={{ padding: '40px', backgroundColor: '#f6f1e8', minHeight: '100vh' }}>
        <p>Loading book details...</p>
      </div>
    )
  }

  if (message) {
    return (
      <div style={{ padding: '40px', backgroundColor: '#f6f1e8', minHeight: '100vh' }}>
        <button
          onClick={() => navigate('/home')}
          style={{
            marginBottom: '20px',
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
        <p>{message}</p>
      </div>
    )
  }

  const materialTypeValue = book.materialType || 'book'
  const isEbook = materialTypeValue === 'ebook'
  const isMagazine = materialTypeValue === 'magazine'
  const isAvailable = (book.availableCopies || 0) > 0
  const showSuccessMessage =
    reserveMessage === 'Item reserved successfully' ||
    reserveMessage === 'Ebook rented successfully'

  const actionDisabled = isEbook
    ? reserving || hasActiveLoan || book.availableCopies <= 0
    : reserving || hasReserved || book.availableCopies <= 0

  const actionButtonText = (() => {
    if (isEbook) {
      if (reserving) return 'Renting...'
      if (hasActiveLoan) return 'Already Rented'
      if (book.availableCopies <= 0) return 'Unavailable'
      return 'Rent Ebook'
    }

    if (reserving) return 'Reserving...'
    if (hasReserved) return 'Already Reserved'
    if (book.availableCopies <= 0) return 'Unavailable'
    if (isMagazine) return 'Reserve Magazine'
    return 'Reserve Book'
  })()

  const policyText = isEbook
    ? `Ebooks are rented instantly for ${EBOOK_RENTAL_DAYS} days and appear directly in My Borrowed Books.`
    : `Reservations expire after ${RESERVATION_EXPIRY_HOURS} hours if they are not issued by admin.`

  return (
    <div style={{ padding: '32px', backgroundColor: '#f6f1e8', minHeight: '100vh' }}>
      <button
        onClick={() => navigate('/home')}
        style={{
          marginBottom: '22px',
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
          backgroundColor: 'white',
          borderRadius: '22px',
          padding: '28px',
          boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
          border: '1px solid #e9dfd0',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: '32px',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
          }}
        >
          <div style={{ width: '320px', maxWidth: '100%', flexShrink: 0 }}>
            {book.coverUrl ? (
              <div
                style={{
                  width: '100%',
                  height: '430px',
                  borderRadius: '18px',
                  backgroundColor: '#f3eee4',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  border: '1px solid #ece3d3',
                }}
              >
                <img
                  src={book.coverUrl}
                  alt={book.title}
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
                  height: '430px',
                  borderRadius: '18px',
                  backgroundColor: '#e7e0d2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#666',
                  fontSize: '15px',
                  fontWeight: '600',
                  border: '1px solid #ece3d3',
                }}
              >
                No Cover Image
              </div>
            )}
          </div>

          <div style={{ flex: 1, minWidth: '300px' }}>
            <div
              style={{
                display: 'flex',
                gap: '10px',
                flexWrap: 'wrap',
                marginBottom: '14px',
              }}
            >
              <div
                style={{
                  padding: '7px 12px',
                  borderRadius: '999px',
                  backgroundColor: isAvailable ? '#dff0d8' : '#f8d7da',
                  color: isAvailable ? '#2e7d32' : '#a94442',
                  fontSize: '13px',
                  fontWeight: '700',
                }}
              >
                {isAvailable ? 'Available Now' : 'Currently Unavailable'}
              </div>

              <div
                style={{
                  padding: '7px 12px',
                  borderRadius: '999px',
                  backgroundColor: '#ece7dc',
                  color: '#5f5a52',
                  fontSize: '13px',
                  fontWeight: '700',
                }}
              >
                {getMaterialTypeLabel(materialTypeValue)}
              </div>

              {book.category && (
                <div
                  style={{
                    padding: '7px 12px',
                    borderRadius: '999px',
                    backgroundColor: '#ece7dc',
                    color: '#5f5a52',
                    fontSize: '13px',
                    fontWeight: '700',
                  }}
                >
                  {book.category}
                </div>
              )}

              {!isEbook && hasReserved && (
                <div
                  style={{
                    padding: '7px 12px',
                    borderRadius: '999px',
                    backgroundColor: '#d9edf7',
                    color: '#31708f',
                    fontSize: '13px',
                    fontWeight: '700',
                  }}
                >
                  Already Reserved
                </div>
              )}

              {isEbook && hasActiveLoan && (
                <div
                  style={{
                    padding: '7px 12px',
                    borderRadius: '999px',
                    backgroundColor: '#d9edf7',
                    color: '#31708f',
                    fontSize: '13px',
                    fontWeight: '700',
                  }}
                >
                  Already Rented
                </div>
              )}
            </div>

            <h1
              style={{
                marginTop: 0,
                marginBottom: '10px',
                fontSize: '48px',
                lineHeight: '1.05',
              }}
            >
              {book.title}
            </h1>

            <p
              style={{
                marginTop: 0,
                marginBottom: '22px',
                fontSize: '20px',
                color: '#6b645a',
              }}
            >
              by <strong>{book.author}</strong>
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                gap: '14px',
                marginBottom: '20px',
              }}
            >
              <div
                style={{
                  backgroundColor: '#fcfaf6',
                  border: '1px solid #ece3d3',
                  borderRadius: '16px',
                  padding: '16px',
                }}
              >
                <p style={{ margin: 0, fontSize: '13px', color: '#736c61', fontWeight: '700' }}>
                  AVAILABLE COPIES
                </p>
                <h3 style={{ margin: '8px 0 0 0', fontSize: '28px' }}>{book.availableCopies}</h3>
              </div>

              <div
                style={{
                  backgroundColor: '#fcfaf6',
                  border: '1px solid #ece3d3',
                  borderRadius: '16px',
                  padding: '16px',
                }}
              >
                <p style={{ margin: 0, fontSize: '13px', color: '#736c61', fontWeight: '700' }}>
                  TOTAL COPIES
                </p>
                <h3 style={{ margin: '8px 0 0 0', fontSize: '28px' }}>{book.totalCopies}</h3>
              </div>
            </div>

            <div
              style={{
                backgroundColor: '#fffaf2',
                border: '1px solid #eadfcd',
                borderRadius: '16px',
                padding: '18px',
                marginBottom: '16px',
              }}
            >
              <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Description</h3>
              <p
                style={{
                  margin: 0,
                  lineHeight: '1.7',
                  color: '#5c574f',
                  fontSize: '16px',
                }}
              >
                {book.description || 'No description available.'}
              </p>
            </div>

            <div
              style={{
                backgroundColor: '#f7f2ea',
                border: '1px solid #eadfcd',
                borderRadius: '16px',
                padding: '16px',
                marginBottom: '18px',
              }}
            >
              <p style={{ margin: 0, color: '#5f5a52', lineHeight: '1.6' }}>
                <strong>{isEbook ? 'Rental Policy:' : 'Reservation Policy:'}</strong> {policyText}
              </p>
            </div>

            <button
              onClick={isEbook ? handleRentEbook : handleReservePhysical}
              disabled={actionDisabled}
              style={{
                padding: '14px 20px',
                border: 'none',
                borderRadius: '12px',
                backgroundColor: actionDisabled ? '#999999' : '#2d3b2f',
                color: 'white',
                cursor: actionDisabled ? 'not-allowed' : 'pointer',
                fontSize: '16px',
                fontWeight: '700',
                minWidth: '190px',
              }}
            >
              {actionButtonText}
            </button>

            {reserveMessage && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  backgroundColor: showSuccessMessage ? '#dff0d8' : '#f8d7da',
                  color: showSuccessMessage ? '#2e7d32' : '#a94442',
                  border: showSuccessMessage ? '1px solid #cfe6c7' : '1px solid #efc7cb',
                  fontWeight: '600',
                }}
              >
                {reserveMessage}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}