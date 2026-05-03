import { useEffect, useMemo, useState } from 'react'
import {
  collection,
  getDocs,
  query,
  where,
  runTransaction,
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore'
import { useNavigate } from 'react-router-dom'
import { auth, db } from '../Services/firebase'

export default function MyBorrowedBooksPage() {
  const [loans, setLoans] = useState([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [actionMessage, setActionMessage] = useState('')
  const [returningLoanId, setReturningLoanId] = useState('')
  const [renewingLoanId, setRenewingLoanId] = useState('')

  const navigate = useNavigate()

  useEffect(() => {
    //get the current loans the user has w/ the book details
    const fetchLoans = async () => {
      try {
        const currentUser = auth.currentUser

        if (!currentUser) {
          setMessage('You must be logged in to view borrowed books')
          setLoading(false)
          return
        }

        const loansRef = collection(db, 'loans')
        const q = query(
          loansRef,
          where('userId', '==', currentUser.uid),
          where('status', '==', 'active')
        )

        const querySnapshot = await getDocs(q)

        const loanList = await Promise.all(
          querySnapshot.docs.map(async (docItem) => {
            const loanData = docItem.data()

            let bookData = null

            if (loanData.bookId) {
              const bookRef = doc(db, 'books', loanData.bookId)
              const bookSnap = await getDoc(bookRef)

              if (bookSnap.exists()) {
                bookData = bookSnap.data()
              }
            }

            return {
              id: docItem.id,
              ...loanData,
              bookTitle: loanData.bookTitle || bookData?.title || 'Untitled Book',
              coverUrl: bookData?.coverUrl || '',
              author: bookData?.author || '',
              category: bookData?.category || '',
              materialType: loanData.materialType || bookData?.materialType || 'book',
            }
          })
        )

        setLoans(loanList)
      } catch (error) {
        console.log('Borrowed books error:', error)
        setMessage(error.message || 'Failed to load borrowed books')
      } finally {
        setLoading(false)
      }
    }

    fetchLoans()
  }, [])

  //Sort the loans by due date
  const sortedLoans = useMemo(() => {
    return [...loans].sort((a, b) => {
      const aDate = a.dueDate?.toDate ? a.dueDate.toDate().getTime() : Infinity
      const bDate = b.dueDate?.toDate ? b.dueDate.toDate().getTime() : Infinity
      return aDate - bDate
    })
  }, [loans])

  //Gives the colour for due due soon overdue 
  const getLoanState = (loan) => {
    if (!loan.dueDate?.toDate) {
      return {
        label: 'No Due Date',
        color: '#666666',
        bg: '#ece7dc',
        overdue: false,
      }
    }

    const dueDate = loan.dueDate.toDate()
    const today = new Date()

    const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    const dueOnly = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate())

    const diffMs = dueOnly - todayOnly
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

    if (diffDays < 0) {
      const overdueDays = Math.abs(diffDays)

      return {
        label: `Overdue by ${overdueDays} day${overdueDays === 1 ? '' : 's'}`,
        color: '#a94442',
        bg: '#f8d7da',
        overdue: true,
      }
    }

    if (diffDays <= 3) {
      return {
        label: `Due Soon (${diffDays} day${diffDays === 1 ? '' : 's'} left)`,
        color: '#8a6d3b',
        bg: '#fff3cd',
        overdue: false,
      }
    }

    return {
      label: `On Time (${diffDays} days left)`,
      color: '#2e7d32',
      bg: '#dff0d8',
      overdue: false,
    }
  }

  //when click return book remove it from loan and increase available count
  const handleReturnBook = async (loan) => {
    const currentUser = auth.currentUser

    if (!currentUser) {
      setActionMessage('You must be logged in to return a book')
      return
    }

    setReturningLoanId(loan.id)
    setActionMessage('')

    try {
      await runTransaction(db, async (transaction) => {
        const loanRef = doc(db, 'loans', loan.id)
        const bookRef = doc(db, 'books', loan.bookId)

        const loanSnap = await transaction.get(loanRef)
        const bookSnap = await transaction.get(bookRef)

        if (!loanSnap.exists()) {
          throw new Error('Loan not found')
        }

        if (!bookSnap.exists()) {
          throw new Error('Book not found')
        }

        const loanData = loanSnap.data()
        const bookData = bookSnap.data()

        if (loanData.userId !== currentUser.uid) {
          throw new Error('You cannot return this loan')
        }

        if (loanData.status !== 'active') {
          throw new Error('Loan is no longer active')
        }

        transaction.update(loanRef, {
          status: 'returned',
          returnedAt: serverTimestamp(),
        })

        transaction.update(bookRef, {
          availableCopies: (bookData.availableCopies || 0) + 1,
        })
      })

      setLoans((prevLoans) => prevLoans.filter((item) => item.id !== loan.id))
      setActionMessage('Book returned successfully')
    } catch (error) {
      console.log('Return book error:', error)
      setActionMessage(error.message || 'Failed to return book')
    } finally {
      setReturningLoanId('')
    }
  }

  //Extends a loan by 7 days if not overdue already
  const handleRenewBook = async (loan) => {
    const currentUser = auth.currentUser

    if (!currentUser) {
      setActionMessage('You must be logged in to renew a book')
      return
    }

    setRenewingLoanId(loan.id)
    setActionMessage('')

    try {
      await runTransaction(db, async (transaction) => {
        const loanRef = doc(db, 'loans', loan.id)
        const loanSnap = await transaction.get(loanRef)

        if (!loanSnap.exists()) {
          throw new Error('Loan not found')
        }

        const loanData = loanSnap.data()

        if (loanData.userId !== currentUser.uid) {
          throw new Error('You cannot renew this loan')
        }

        if (loanData.status !== 'active') {
          throw new Error('Loan is no longer active')
        }

        const currentRenewCount = loanData.renewCount || 0

        if (currentRenewCount >= 1) {
          throw new Error('This loan has already been renewed once')
        }

        if (!loanData.dueDate?.toDate) {
          throw new Error('Due date is missing')
        }

        const currentDueDate = loanData.dueDate.toDate()

        if (currentDueDate < new Date()) {
          throw new Error('Overdue books cannot be renewed')
        }

        const newDueDate = new Date(currentDueDate)
        newDueDate.setDate(newDueDate.getDate() + 7)

        transaction.update(loanRef, {
          dueDate: Timestamp.fromDate(newDueDate),
          renewCount: currentRenewCount + 1,
          renewedAt: serverTimestamp(),
        })
      })

      setLoans((prevLoans) =>
        prevLoans.map((item) => {
          if (item.id !== loan.id) return item

          const oldDueDate = item.dueDate?.toDate ? item.dueDate.toDate() : new Date()
          const newDueDate = new Date(oldDueDate)
          newDueDate.setDate(newDueDate.getDate() + 7)

          return {
            ...item,
            dueDate: Timestamp.fromDate(newDueDate),
            renewCount: (item.renewCount || 0) + 1,
          }
        })
      )

      setActionMessage('Book renewed successfully')
    } catch (error) {
      console.log('Renew book error:', error)
      setActionMessage(error.message || 'Failed to renew book')
    } finally {
      setRenewingLoanId('')
    }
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
            My Borrowed Books
          </h1>
          <p style={{ margin: 0, color: '#5f5a52' }}>
            View the books currently issued to your account.
          </p>
        </div>

        {loading && <p>Loading borrowed books...</p>}
        {message && <p>{message}</p>}
        {actionMessage && (
          <p style={{ color: actionMessage.includes('successfully') ? 'green' : 'red' }}>
            {actionMessage}
          </p>
        )}

        {!loading && !message && sortedLoans.length === 0 && (
          <div
            style={{
              backgroundColor: 'white',
              padding: '24px',
              borderRadius: '14px',
              border: '1px solid #ece3d3',
            }}
          >
            <p style={{ margin: 0 }}>You do not have any borrowed books right now.</p>
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '22px',
          }}
        >
          {sortedLoans.map((loan) => {
            const renewCount = loan.renewCount || 0
            const alreadyRenewed = renewCount >= 1
            const loanState = getLoanState(loan)
            const isEbook = (loan.materialType || 'book') === 'ebook'

            return (
              <div
                key={loan.id}
                onClick={() => {
                  if (loan.bookId) {
                    navigate(`/book/${loan.bookId}`)
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if ((event.key === 'Enter' || event.key === ' ') && loan.bookId) {
                    event.preventDefault()
                    navigate(`/book/${loan.bookId}`)
                  }
                }}
                style={{
                  backgroundColor: 'white',
                  padding: '18px',
                  borderRadius: '16px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                  border: loanState.overdue ? '2px solid #a94442' : '1px solid #ece3d3',
                  cursor: loan.bookId ? 'pointer' : 'default',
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
                    backgroundColor: loanState.bg,
                    color: loanState.color,
                    fontSize: '13px',
                    fontWeight: '700',
                  }}
                >
                  {loanState.label}
                </div>

                {loan.coverUrl ? (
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
                      src={loan.coverUrl}
                      alt={loan.bookTitle}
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
                  {loan.bookTitle || 'Untitled Book'}
                </h2>

                {loan.author && (
                  <p style={{ marginTop: 0, marginBottom: '8px' }}>
                    <strong>Author:</strong> {loan.author}
                  </p>
                )}

                {loan.category && (
                  <p style={{ marginTop: 0, marginBottom: '8px' }}>
                    <strong>Category:</strong> {loan.category}
                  </p>
                )}

                <p style={{ marginTop: 0, marginBottom: '8px' }}>
                  <strong>Status:</strong> {loan.status}
                </p>

                <p style={{ marginTop: 0, marginBottom: '8px' }}>
                  <strong>Loaned At:</strong>{' '}
                  {loan.loanedAt?.toDate
                    ? loan.loanedAt.toDate().toLocaleString()
                    : 'Pending timestamp'}
                </p>

                <p style={{ marginTop: 0, marginBottom: '8px' }}>
                  <strong>Due Date:</strong>{' '}
                  {loan.dueDate?.toDate
                    ? loan.dueDate.toDate().toLocaleDateString()
                    : 'No due date'}
                </p>

                <p style={{ marginTop: 0, marginBottom: '16px' }}>
                  <strong>Renewals Used:</strong> {renewCount} / 1
                </p>

                <div style={{ display: 'flex', gap: '10px', marginTop: 'auto', flexWrap: 'wrap' }}>
                  <button
                    onClick={(event) => {
                      event.stopPropagation()
                      handleRenewBook(loan)
                    }}
                    disabled={
                      renewingLoanId === loan.id ||
                      returningLoanId === loan.id ||
                      alreadyRenewed ||
                      loanState.overdue
                    }
                    style={{
                      padding: '10px 14px',
                      border: 'none',
                      borderRadius: '10px',
                      backgroundColor:
                        alreadyRenewed || loanState.overdue ? '#999999' : '#8b6f47',
                      color: 'white',
                      cursor:
                        renewingLoanId === loan.id ||
                        returningLoanId === loan.id ||
                        alreadyRenewed ||
                        loanState.overdue
                          ? 'not-allowed'
                          : 'pointer',
                      fontWeight: '600',
                    }}
                  >
                    {renewingLoanId === loan.id
                      ? 'Renewing...'
                      : alreadyRenewed
                      ? 'Renewed'
                      : loanState.overdue
                      ? 'Cannot Renew'
                      : 'Renew 7 Days'}
                  </button>

                  {isEbook && (
                    <button
                      onClick={(event) => {
                        event.stopPropagation()
                        handleReturnBook(loan)
                      }}
                      disabled={returningLoanId === loan.id || renewingLoanId === loan.id}
                      style={{
                        padding: '10px 14px',
                        border: 'none',
                        borderRadius: '10px',
                        backgroundColor: '#a94442',
                        color: 'white',
                        cursor:
                          returningLoanId === loan.id || renewingLoanId === loan.id
                            ? 'not-allowed'
                            : 'pointer',
                        fontWeight: '600',
                      }}
                    >
                      {returningLoanId === loan.id ? 'Returning...' : 'Return Ebook'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}