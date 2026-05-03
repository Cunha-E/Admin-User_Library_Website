import { useEffect, useMemo, useState } from 'react'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  runTransaction,
  Timestamp,
  updateDoc,
  where,
  serverTimestamp,
} from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { useNavigate } from 'react-router-dom'
import { auth, db, storage } from '../Services/firebase'


//Making the admin page
export default function AdminPage() {
  const navigate = useNavigate()

  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [materialType, setMaterialType] = useState('book')
  const [totalCopies, setTotalCopies] = useState('')
  const [availableCopies, setAvailableCopies] = useState('')
  const [selectedImage, setSelectedImage] = useState(null)

  const [books, setBooks] = useState([])
  const [reservations, setReservations] = useState([])
  const [loans, setLoans] = useState([])
  const [users, setUsers] = useState([])

  const [reservationSearch, setReservationSearch] = useState('')
  const [loanSearch, setLoanSearch] = useState('')
  const [bookSearch, setBookSearch] = useState('')

  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingBooks, setLoadingBooks] = useState(true)
  const [loadingReservations, setLoadingReservations] = useState(true)
  const [loadingLoans, setLoadingLoans] = useState(true)
  const [issuingLoanId, setIssuingLoanId] = useState('')
  const [returningLoanId, setReturningLoanId] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const [editingBookId, setEditingBookId] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editAuthor, setEditAuthor] = useState('')
  const [editCategory, setEditCategory] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editMaterialType, setEditMaterialType] = useState('book')
  const [editTotalCopies, setEditTotalCopies] = useState('')
  const [editAvailableCopies, setEditAvailableCopies] = useState('')
  const [editSelectedImage, setEditSelectedImage] = useState(null)

//If no material type return book
  const getMaterialTypeLabel = (value) => {
    if (!value) return 'Book'
    return value.charAt(0).toUpperCase() + value.slice(1)
  }
//Check if the reserv expired or not
  const isReservationExpired = (reservationData) => {
    if (!reservationData.expiresAt?.toDate) return false
    return reservationData.expiresAt.toDate() < new Date()
  }
//If it expired then remove from that user and the book count goes back up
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

  //Badges that show the reservation status
  const getReservationExpiryState = (reservation) => {
    if (!reservation.expiresAt?.toDate) {
      return {
        label: 'No Expiry Set',
        bg: '#ece7dc',
        color: '#666666',
      }
    }

    const expiresAt = reservation.expiresAt.toDate()
    const now = new Date()
    const diffMs = expiresAt.getTime() - now.getTime()

    if (diffMs <= 0) {
      return {
        label: 'Expired',
        bg: '#f8d7da',
        color: '#a94442',
      }
    }

    const diffHours = diffMs / (1000 * 60 * 60)

    if (diffHours <= 6) {
      return {
        label: 'Expiring Soon',
        bg: '#fff3cd',
        color: '#8a6d3b',
      }
    }

    return {
      label: 'Active',
      bg: '#dff0d8',
      color: '#2e7d32',
    }
  }

  //Makes the timestamp a countdown
  const getReservationTimeLeft = (reservation) => {
    if (!reservation.expiresAt?.toDate) {
      return 'No expiry set'
    }

    const expiresAt = reservation.expiresAt.toDate()
    const now = new Date()
    const diffMs = expiresAt.getTime() - now.getTime()

    if (diffMs <= 0) {
      return 'Expired'
    }

    const totalMinutes = Math.floor(diffMs / (1000 * 60))
    const days = Math.floor(totalMinutes / (60 * 24))
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
    const minutes = totalMinutes % 60

    if (days > 0) {
      return `${days}d ${hours}h left`
    }

    if (hours > 0) {
      return `${hours}h ${minutes}m left`
    }

    return `${minutes}m left`
  }

  //Load the books and shtuff so admin can see
  const fetchBooks = async () => {
    try {
      setLoadingBooks(true)
      const querySnapshot = await getDocs(collection(db, 'books'))
      const bookList = querySnapshot.docs.map((docItem) => ({
        id: docItem.id,
        ...docItem.data(),
      }))
      setBooks(bookList)
    } catch (error) {
      console.log('Fetch books error:', error)
      setMessage('Failed to load books')
    } finally {
      setLoadingBooks(false)
    }
  }

  //Get the reservations from all users, ones that run out get expired
  const fetchReservations = async () => {
    try {
      setLoadingReservations(true)

      const reservationsRef = collection(db, 'reservations')
      const q = query(reservationsRef, where('status', '==', 'active'))
      const querySnapshot = await getDocs(q)

      const expiredReservations = querySnapshot.docs.filter((docItem) =>
        isReservationExpired(docItem.data())
      )

      if (expiredReservations.length > 0) {
        await Promise.all(
          expiredReservations.map((docItem) => expireReservationById(docItem.id))
        )
      }

      const finalSnapshot = expiredReservations.length > 0
        ? await getDocs(q)
        : querySnapshot

      const reservationList = finalSnapshot.docs
        .map((docItem) => ({
          id: docItem.id,
          ...docItem.data(),
        }))
        .filter((reservation) => !isReservationExpired(reservation))

      setReservations(reservationList)
    } catch (error) {
      console.log('Fetch reservations error:', error)
      setMessage('Failed to load reservations')
    } finally {
      setLoadingReservations(false)
    }
  }

  //Get all the loans active ones first
  const fetchLoans = async () => {
    try {
      setLoadingLoans(true)

      const loansRef = collection(db, 'loans')
      const querySnapshot = await getDocs(loansRef)

      const loanList = querySnapshot.docs.map((docItem) => ({
        id: docItem.id,
        ...docItem.data(),
      }))

      setLoans(loanList)
    } catch (error) {
      console.log('Fetch loans error:', error)
      setMessage('Failed to load loans')
    } finally {
      setLoadingLoans(false)
    }
  }

  //whenever this is called it basically lets you get the profile info so the recrods for loans and reserves shows the name and email of who it is
  const fetchUsers = async () => {
    try {
      const querySnapshot = await getDocs(collection(db, 'users'))
      const userList = querySnapshot.docs.map((docItem) => ({
        id: docItem.id,
        ...docItem.data(),
      }))
      setUsers(userList)
    } catch (error) {
      console.log('Fetch users error:', error)
      setMessage('Failed to load users')
    }
  }

  //simple refresh button incase someone doesnt know how to f5
  const refreshAllData = async () => {
    try {
      setRefreshing(true)
      await Promise.all([fetchBooks(), fetchReservations(), fetchLoans(), fetchUsers()])
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    refreshAllData()
  }, [])

  //Sort the reservations by date, closest to expiry date first
  const sortedReservations = useMemo(() => {
    return [...reservations].sort((a, b) => {
      const aExpiry = a.expiresAt?.toDate ? a.expiresAt.toDate().getTime() : Infinity
      const bExpiry = b.expiresAt?.toDate ? b.expiresAt.toDate().getTime() : Infinity

      if (aExpiry !== bExpiry) {
        return aExpiry - bExpiry
      }

      const aReservedAt = a.reservedAt?.toDate ? a.reservedAt.toDate().getTime() : 0
      const bReservedAt = b.reservedAt?.toDate ? b.reservedAt.toDate().getTime() : 0

      return bReservedAt - aReservedAt
    })
  }, [reservations])

  //Loans get sorted by due date so active ones and closest due are first 
  const sortedLoans = useMemo(() => {
    const statusOrder = {
      active: 0,
      returned: 1,
    }

    return [...loans].sort((a, b) => {
      const aOrder = statusOrder[a.status] ?? 2
      const bOrder = statusOrder[b.status] ?? 2

      if (aOrder !== bOrder) {
        return aOrder - bOrder
      }

      if (a.status === 'returned' && b.status === 'returned') {
        const aReturnedAt = a.returnedAt?.toDate ? a.returnedAt.toDate().getTime() : 0
        const bReturnedAt = b.returnedAt?.toDate ? b.returnedAt.toDate().getTime() : 0
        return bReturnedAt - aReturnedAt
      }

      const aDueDate = a.dueDate?.toDate ? a.dueDate.toDate().getTime() : Infinity
      const bDueDate = b.dueDate?.toDate ? b.dueDate.toDate().getTime() : Infinity

      if (aDueDate !== bDueDate) {
        return aDueDate - bDueDate
      }

      const aLoanedAt = a.loanedAt?.toDate ? a.loanedAt.toDate().getTime() : 0
      const bLoanedAt = b.loanedAt?.toDate ? b.loanedAt.toDate().getTime() : 0

      return bLoanedAt - aLoanedAt
    })
  }, [loans])

  //This is what keeps track of how many active loans books requests etc... on the admin page
  const dashboardStats = useMemo(() => {
    const totalBooks = books.length
    const activeReservations = reservations.length
    const activeLoans = loans.filter((loan) => loan.status === 'active').length

    const overdueLoans = loans.filter((loan) => {
      if (loan.status !== 'active') return false
      if (!loan.dueDate?.toDate) return false

      const dueDate = loan.dueDate.toDate()
      const today = new Date()

      const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate())
      const dueOnly = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate())

      return dueOnly < todayOnly
    }).length

    return {
      totalBooks,
      activeReservations,
      activeLoans,
      overdueLoans,
    }
  }, [books, reservations, loans])

  //Gets user info to show in the loan part
  const getUserDisplay = (userId) => {
    const foundUser = users.find((user) => user.id === userId)

    if (!foundUser) return userId

    if (foundUser.name && foundUser.email) {
      return `${foundUser.name} (${foundUser.email})`
    }

    if (foundUser.name) return foundUser.name
    if (foundUser.email) return foundUser.email

    return userId
  }
//Search bar filter for reservations
  const filteredReservations = useMemo(() => {
    const search = reservationSearch.trim().toLowerCase()

    if (!search) return sortedReservations

    return sortedReservations.filter((reservation) => {
      const borrowerText = getUserDisplay(reservation.userId).toLowerCase()
      const bookTitle = reservation.bookTitle?.toLowerCase() || ''
      const status = reservation.status?.toLowerCase() || ''
      const materialTypeValue = (reservation.materialType || 'book').toLowerCase()

      return (
        borrowerText.includes(search) ||
        bookTitle.includes(search) ||
        status.includes(search) ||
        materialTypeValue.includes(search)
      )
    })
  }, [sortedReservations, reservationSearch, users])

  //Filter loans based on search bar
  const filteredLoans = useMemo(() => {
    const search = loanSearch.trim().toLowerCase()

    if (!search) return sortedLoans

    return sortedLoans.filter((loan) => {
      const borrowerText = getUserDisplay(loan.userId).toLowerCase()
      const bookTitle = loan.bookTitle?.toLowerCase() || ''
      const status = loan.status?.toLowerCase() || ''
      const materialTypeValue = (loan.materialType || 'book').toLowerCase()

      return (
        borrowerText.includes(search) ||
        bookTitle.includes(search) ||
        status.includes(search) ||
        materialTypeValue.includes(search)
      )
    })
  }, [sortedLoans, loanSearch, users])

  //Filter inventory based on search box
  const filteredBooks = useMemo(() => {
    const search = bookSearch.trim().toLowerCase()

    if (!search) return books

    return books.filter((book) => {
      const titleValue = book.title?.toLowerCase() || ''
      const authorValue = book.author?.toLowerCase() || ''
      const categoryValue = book.category?.toLowerCase() || ''
      const materialTypeValue = (book.materialType || 'book').toLowerCase()

      return (
        titleValue.includes(search) ||
        authorValue.includes(search) ||
        categoryValue.includes(search) ||
        materialTypeValue.includes(search)
      )
    })
  }, [books, bookSearch])

  // This is the little tag that says returned overdue no due date due soon and colour codes it
  const getLoanState = (loan) => {
    if (loan.status === 'returned') {
      return {
        label: 'Returned',
        color: '#2e7d32',
        bg: '#dff0d8',
      }
    }

    if (!loan.dueDate?.toDate) {
      return {
        label: 'No Due Date',
        color: '#666666',
        bg: '#ece7dc',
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
      }
    }

    if (diffDays <= 3) {
      return {
        label: `Due Soon (${diffDays} day${diffDays === 1 ? '' : 's'} left)`,
        color: '#8a6d3b',
        bg: '#fff3cd',
      }
    }

    return {
      label: 'Active',
      color: '#2e7d32',
      bg: '#dff0d8',
    }
  }

//Reset the add material successfull add
  const resetAddForm = () => {
    setTitle('')
    setAuthor('')
    setCategory('')
    setDescription('')
    setMaterialType('book')
    setTotalCopies('')
    setAvailableCopies('')
    setSelectedImage(null)
  }

  //Copies the chosen books stuff for ease of edditing
  const startEditing = (book) => {
    setEditingBookId(book.id)
    setEditTitle(book.title || '')
    setEditAuthor(book.author || '')
    setEditCategory(book.category || '')
    setEditDescription(book.description || '')
    setEditMaterialType(book.materialType || 'book')
    setEditTotalCopies(book.totalCopies ?? '')
    setEditAvailableCopies(book.availableCopies ?? '')
    setEditSelectedImage(null)
    setMessage('')
  }

  //cancel edition lol
  const cancelEditing = () => {
    setEditingBookId(null)
    setEditTitle('')
    setEditAuthor('')
    setEditCategory('')
    setEditDescription('')
    setEditMaterialType('book')
    setEditTotalCopies('')
    setEditAvailableCopies('')
    setEditSelectedImage(null)
  }

  //Does the add book stuff and makes sure nothings missing  this is for optional photo
  const handleAddBook = async (e) => {
    e.preventDefault()
    setMessage('')

    if (
      !title ||
      !author ||
      !category ||
      !description ||
      totalCopies === '' ||
      availableCopies === ''
    ) {
      setMessage('Please fill in all required fields')
      return
    }

    if (Number(availableCopies) > Number(totalCopies)) {
      setMessage('Available copies cannot be more than total copies')
      return
    }

    setLoading(true)

    try {
      let coverUrl = ''

      if (selectedImage) {
        const imageRef = ref(
          storage,
          `book-covers/${Date.now()}-${selectedImage.name}`
        )

        await uploadBytes(imageRef, selectedImage)
        coverUrl = await getDownloadURL(imageRef)
      }

      await addDoc(collection(db, 'books'), {
        title: title.trim(),
        author: author.trim(),
        category: category.trim(),
        description: description.trim(),
        materialType,
        totalCopies: Number(totalCopies),
        availableCopies: Number(availableCopies),
        coverUrl,
      })

      setMessage('Book added successfully')
      resetAddForm()
      await fetchBooks()
    } catch (error) {
      console.log('Add book error:', error)
      setMessage('Failed to add book')
    } finally {
      setLoading(false)
    }
  }

  //Delete and asks to confirm just incase its a misclick
  const handleDeleteBook = async (bookId, bookTitle) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to delete "${bookTitle}"?`
    )

    if (!confirmDelete) return

    try {
      await deleteDoc(doc(db, 'books', bookId))
      setBooks((prevBooks) => prevBooks.filter((book) => book.id !== bookId))
      setMessage('Book deleted successfully')
    } catch (error) {
      console.log('Delete book error:', error)
      setMessage('Failed to delete book')
    }
  }

  //When you edit the book update it
  const handleUpdateBook = async (bookId) => {
    setMessage('')

    if (
      !editTitle ||
      !editAuthor ||
      !editCategory ||
      !editDescription ||
      editTotalCopies === '' ||
      editAvailableCopies === ''
    ) {
      setMessage('Please fill in all edit fields')
      return
    }

    if (Number(editAvailableCopies) > Number(editTotalCopies)) {
      setMessage('Available copies cannot be more than total copies')
      return
    }

    try {
      let updatedData = {
        title: editTitle.trim(),
        author: editAuthor.trim(),
        category: editCategory.trim(),
        description: editDescription.trim(),
        materialType: editMaterialType,
        totalCopies: Number(editTotalCopies),
        availableCopies: Number(editAvailableCopies),
      }

      if (editSelectedImage) {
        const imageRef = ref(
          storage,
          `book-covers/${Date.now()}-${editSelectedImage.name}`
        )

        await uploadBytes(imageRef, editSelectedImage)
        const newCoverUrl = await getDownloadURL(imageRef)
        updatedData.coverUrl = newCoverUrl
      }

      await updateDoc(doc(db, 'books', bookId), updatedData)

      setBooks((prevBooks) =>
        prevBooks.map((book) =>
          book.id === bookId ? { ...book, ...updatedData } : book
        )
      )

      setMessage('Book updated successfully')
      cancelEditing()
    } catch (error) {
      console.log('Update book error:', error)
      setMessage('Failed to update book')
    }
  }

  //change reservation to Loan
  const handleIssueLoan = async (reservation) => {
    setMessage('')
    setIssuingLoanId(reservation.id)

    try {
      const dueDate = new Date()
      dueDate.setDate(dueDate.getDate() + 14)

      const result = await runTransaction(db, async (transaction) => {
        const reservationRef = doc(db, 'reservations', reservation.id)
        const reservationSnap = await transaction.get(reservationRef)

        if (!reservationSnap.exists()) {
          throw new Error('Reservation not found')
        }

        const reservationData = reservationSnap.data()

        if (reservationData.status !== 'active') {
          throw new Error('Reservation is no longer active')
        }

        const bookRef = doc(db, 'books', reservationData.bookId)
        const bookSnap = await transaction.get(bookRef)

        if (isReservationExpired(reservationData)) {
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

          return { expired: true }
        }

        const materialTypeValue =
          reservationData.materialType ||
          (bookSnap.exists() ? bookSnap.data().materialType || 'book' : 'book')

        const newLoanRef = doc(collection(db, 'loans'))

        transaction.set(newLoanRef, {
          reservationId: reservation.id,
          userId: reservationData.userId,
          bookId: reservationData.bookId,
          bookTitle: reservationData.bookTitle,
          materialType: materialTypeValue,
          status: 'active',
          loanedAt: serverTimestamp(),
          dueDate: Timestamp.fromDate(dueDate),
          issuedBy: auth.currentUser?.uid || '',
          renewCount: 0,
        })

        transaction.update(reservationRef, {
          status: 'issued',
        })

        return { expired: false }
      })

      await fetchReservations()
      await fetchBooks()

      if (result?.expired) {
        setMessage('Reservation expired before it could be issued')
      } else {
        await fetchLoans()
        setMessage('Loan issued successfully')
      }
    } catch (error) {
      console.log('Issue loan error:', error)
      setMessage(error.message || 'Failed to issue loan')
    } finally {
      setIssuingLoanId('')
    }
  }

  //Lets the admin return the item and then the count goes back up
  const handleReturnLoan = async (loan) => {
    setMessage('')
    setReturningLoanId(loan.id)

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
          throw new Error('Item not found')
        }

        const loanData = loanSnap.data()
        const bookData = bookSnap.data()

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

      await fetchLoans()
      await fetchBooks()
      setMessage('Item returned successfully')
    } catch (error) {
      console.log('Return loan error:', error)
      setMessage(error.message || 'Failed to return item')
    } finally {
      setReturningLoanId('')
    }
  }

  return (
    <div style={{ padding: '40px', backgroundColor: '#f6f1e8', minHeight: '100vh' }}>
      <button
        onClick={() => navigate('/home')}
        style={{
          marginBottom: '24px',
          padding: '10px 16px',
          border: 'none',
          borderRadius: '8px',
          backgroundColor: '#2d3b2f',
          color: 'white',
          cursor: 'pointer',
        }}
      >
        Back to Home
      </button>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '20px',
          marginBottom: '10px',
        }}
      >
        <div>
          <h1 style={{ marginTop: 0, marginBottom: '8px' }}>Admin Dashboard</h1>
          <p style={{ margin: 0 }}>Add books, manage inventory, and issue loans.</p>
        </div>

        <button
          onClick={refreshAllData}
          disabled={refreshing}
          style={{
            padding: '10px 16px',
            border: 'none',
            borderRadius: '8px',
            backgroundColor: '#556b7b',
            color: 'white',
            cursor: refreshing ? 'not-allowed' : 'pointer',
          }}
        >
          {refreshing ? 'Refreshing...' : 'Refresh Data'}
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '18px',
          marginBottom: '30px',
        }}
      >
        <div
          style={{
            backgroundColor: 'white',
            padding: '20px',
            borderRadius: '12px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
          }}
        >
          <p style={{ margin: '0 0 8px 0', color: '#666', fontSize: '14px' }}>Total Books</p>
          <h2 style={{ margin: 0, fontSize: '32px' }}>{dashboardStats.totalBooks}</h2>
        </div>

        <div
          style={{
            backgroundColor: 'white',
            padding: '20px',
            borderRadius: '12px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
          }}
        >
          <p style={{ margin: '0 0 8px 0', color: '#666', fontSize: '14px' }}>Active Reservations</p>
          <h2 style={{ margin: 0, fontSize: '32px' }}>{dashboardStats.activeReservations}</h2>
        </div>

        <div
          style={{
            backgroundColor: 'white',
            padding: '20px',
            borderRadius: '12px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
          }}
        >
          <p style={{ margin: '0 0 8px 0', color: '#666', fontSize: '14px' }}>Active Loans</p>
          <h2 style={{ margin: 0, fontSize: '32px' }}>{dashboardStats.activeLoans}</h2>
        </div>

        <div
          style={{
            backgroundColor: 'white',
            padding: '20px',
            borderRadius: '12px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
            border: dashboardStats.overdueLoans > 0 ? '2px solid #a94442' : 'none',
          }}
        >
          <p style={{ margin: '0 0 8px 0', color: '#666', fontSize: '14px' }}>Overdue Loans</p>
          <h2
            style={{
              margin: 0,
              fontSize: '32px',
              color: dashboardStats.overdueLoans > 0 ? '#a94442' : '#2d3b2f',
            }}
          >
            {dashboardStats.overdueLoans}
          </h2>
        </div>
      </div>

      <div
        style={{
          backgroundColor: 'white',
          padding: '24px',
          borderRadius: '12px',
          maxWidth: '700px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
          marginBottom: '30px',
        }}
      >
        <h2 style={{ marginTop: 0 }}>Add Material</h2>

        <form
          onSubmit={handleAddBook}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          <input
            type="text"
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            style={{ padding: '12px', border: '1px solid #ccc', borderRadius: '8px' }}
          />

          <input
            type="text"
            placeholder="Author"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            style={{ padding: '12px', border: '1px solid #ccc', borderRadius: '8px' }}
          />

          <input
            type="text"
            placeholder="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            style={{ padding: '12px', border: '1px solid #ccc', borderRadius: '8px' }}
          />

          <textarea
            placeholder="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows="4"
            style={{
              padding: '12px',
              border: '1px solid #ccc',
              borderRadius: '8px',
              resize: 'vertical',
            }}
          />

          <div>
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: '600' }}>
              Material Type
            </label>
            <select
              value={materialType}
              onChange={(e) => setMaterialType(e.target.value)}
              style={{
                width: '100%',
                padding: '12px',
                border: '1px solid #ccc',
                borderRadius: '8px',
                backgroundColor: 'white',
              }}
            >
              <option value="book">Book</option>
              <option value="magazine">Magazine</option>
              <option value="ebook">Ebook</option>
            </select>
          </div>

          <input
            type="number"
            placeholder="Total Copies"
            value={totalCopies}
            onChange={(e) => setTotalCopies(e.target.value)}
            style={{ padding: '12px', border: '1px solid #ccc', borderRadius: '8px' }}
          />

          <input
            type="number"
            placeholder="Available Copies"
            value={availableCopies}
            onChange={(e) => setAvailableCopies(e.target.value)}
            style={{ padding: '12px', border: '1px solid #ccc', borderRadius: '8px' }}
          />

          <div>
            <label
              style={{
                display: 'block',
                marginBottom: '8px',
                fontWeight: '600',
              }}
            >
              Cover Image
            </label>

            <input
              type="file"
              accept="image/*"
              onChange={(e) => setSelectedImage(e.target.files[0])}
              style={{ padding: '8px 0' }}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              padding: '12px',
              border: 'none',
              borderRadius: '8px',
              backgroundColor: '#2d3b2f',
              color: 'white',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '16px',
              fontWeight: '600',
            }}
          >
            {loading ? 'Adding...' : 'Add'}
          </button>
        </form>
      </div>

      {message && (
        <p
          style={{
            marginBottom: '18px',
            color:
              message === 'Book added successfully' ||
              message === 'Book deleted successfully' ||
              message === 'Book updated successfully' ||
              message === 'Loan issued successfully' ||
              message === 'Item returned successfully'
                ? 'green'
                : 'red',
          }}
        >
          {message}
        </p>
      )}

      <div
        style={{
          backgroundColor: 'white',
          padding: '24px',
          borderRadius: '12px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
          marginBottom: '30px',
        }}
      >
        <h2 style={{ marginTop: 0 }}>Active Reservations</h2>
        <p style={{ marginTop: 0, color: '#5f5a52' }}>
          Sorted by soonest expiry first.
        </p>

        <input
          type="text"
          placeholder="Search reservations by book, borrower, email, status, or type"
          value={reservationSearch}
          onChange={(e) => setReservationSearch(e.target.value)}
          style={{
            width: '100%',
            maxWidth: '460px',
            padding: '12px 14px',
            border: '1px solid #ccc',
            borderRadius: '8px',
            marginBottom: '18px',
            boxSizing: 'border-box',
          }}
        />

        {loadingReservations && <p>Loading reservations...</p>}

        {!loadingReservations && filteredReservations.length === 0 && (
          <p>{reservationSearch.trim() ? 'No matching reservations.' : 'No active reservations.'}</p>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '20px',
          }}
        >
          {filteredReservations.map((reservation) => {
            const expiryState = getReservationExpiryState(reservation)

            return (
              <div
                key={reservation.id}
                style={{
                  border: '1px solid #e4ddd0',
                  borderRadius: '12px',
                  padding: '18px',
                  backgroundColor: '#fcfaf6',
                }}
              >
                <div
                  style={{
                    display: 'inline-block',
                    marginBottom: '12px',
                    padding: '6px 10px',
                    borderRadius: '999px',
                    backgroundColor: expiryState.bg,
                    color: expiryState.color,
                    fontSize: '13px',
                    fontWeight: '700',
                  }}
                >
                  {expiryState.label}
                </div>

                <h3 style={{ marginTop: 0, marginBottom: '10px' }}>
                  {reservation.bookTitle}
                </h3>

                <p><strong>Type:</strong> {getMaterialTypeLabel(reservation.materialType || 'book')}</p>
                <p><strong>Status:</strong> {reservation.status}</p>
                <p><strong>Borrower:</strong> {getUserDisplay(reservation.userId)}</p>
                <p>
                  <strong>Reserved At:</strong>{' '}
                  {reservation.reservedAt?.toDate
                    ? reservation.reservedAt.toDate().toLocaleString()
                    : 'Pending timestamp'}
                </p>

                <p>
                  <strong>Expires At:</strong>{' '}
                  {reservation.expiresAt?.toDate
                    ? reservation.expiresAt.toDate().toLocaleString()
                    : 'No expiry set'}
                </p>

                <p>
                  <strong>Time Left:</strong> {getReservationTimeLeft(reservation)}
                </p>

                <button
                  onClick={() => handleIssueLoan(reservation)}
                  disabled={issuingLoanId === reservation.id}
                  style={{
                    marginTop: '10px',
                    padding: '10px 14px',
                    border: 'none',
                    borderRadius: '8px',
                    backgroundColor: '#2d3b2f',
                    color: 'white',
                    cursor: issuingLoanId === reservation.id ? 'not-allowed' : 'pointer',
                  }}
                >
                  {issuingLoanId === reservation.id ? 'Issuing...' : 'Issue 14-Day Loan'}
                </button>
              </div>
            )
          })}
        </div>
      </div>

      <div
        style={{
          backgroundColor: 'white',
          padding: '24px',
          borderRadius: '12px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
          marginBottom: '30px',
        }}
      >
        <h2 style={{ marginTop: 0 }}>All Loans</h2>
        <p style={{ marginTop: 0, color: '#5f5a52' }}>
          Active loans show first. Returned loans show after.
        </p>

        <input
          type="text"
          placeholder="Search loans by book, borrower, email, status, or type"
          value={loanSearch}
          onChange={(e) => setLoanSearch(e.target.value)}
          style={{
            width: '100%',
            maxWidth: '460px',
            padding: '12px 14px',
            border: '1px solid #ccc',
            borderRadius: '8px',
            marginBottom: '18px',
            boxSizing: 'border-box',
          }}
        />

        {loadingLoans && <p>Loading loans...</p>}

        {!loadingLoans && filteredLoans.length === 0 && (
          <p>{loanSearch.trim() ? 'No matching loans.' : 'No loans found.'}</p>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '20px',
          }}
        >
          {filteredLoans.map((loan) => {
            const loanState = getLoanState(loan)

            return (
              <div
                key={loan.id}
                style={{
                  border: '1px solid #e4ddd0',
                  borderRadius: '12px',
                  padding: '18px',
                  backgroundColor: '#fcfaf6',
                }}
              >
                <div
                  style={{
                    display: 'inline-block',
                    marginBottom: '12px',
                    padding: '6px 10px',
                    borderRadius: '999px',
                    backgroundColor: loanState.bg,
                    color: loanState.color,
                    fontSize: '13px',
                    fontWeight: '700',
                  }}
                >
                  {loanState.label}
                </div>

                <h3 style={{ marginTop: 0, marginBottom: '10px' }}>
                  {loan.bookTitle || 'Untitled Book'}
                </h3>

                <p><strong>Type:</strong> {getMaterialTypeLabel(loan.materialType || 'book')}</p>
                <p><strong>Status:</strong> {loan.status}</p>
                <p><strong>Borrower:</strong> {getUserDisplay(loan.userId)}</p>
                <p><strong>Book ID:</strong> {loan.bookId}</p>
                <p><strong>Renewals:</strong> {loan.renewCount || 0}</p>
                <p><strong>Issued By:</strong> {loan.issuedBy === 'self-service' ? 'Self-Service Ebook Rental' : loan.issuedBy || 'Admin'}</p>

                <p>
                  <strong>Loaned At:</strong>{' '}
                  {loan.loanedAt?.toDate
                    ? loan.loanedAt.toDate().toLocaleString()
                    : 'Pending timestamp'}
                </p>

                <p>
                  <strong>Due Date:</strong>{' '}
                  {loan.dueDate?.toDate
                    ? loan.dueDate.toDate().toLocaleDateString()
                    : 'No due date'}
                </p>

                {loan.returnedAt?.toDate && (
                  <p>
                    <strong>Returned At:</strong> {loan.returnedAt.toDate().toLocaleString()}
                  </p>
                )}

                {loan.status === 'active' && (
                  <button
                    onClick={() => handleReturnLoan(loan)}
                    disabled={returningLoanId === loan.id}
                    style={{
                      marginTop: '10px',
                      padding: '10px 14px',
                      border: 'none',
                      borderRadius: '8px',
                      backgroundColor: '#a94442',
                      color: 'white',
                      cursor: returningLoanId === loan.id ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {returningLoanId === loan.id ? 'Returning...' : 'Return Item'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div
        style={{
          backgroundColor: 'white',
          padding: '24px',
          borderRadius: '12px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
        }}
      >
        <h2 style={{ marginTop: 0 }}>Manage Materials</h2>

        <input
          type="text"
          placeholder="Search by title, author, category, or type"
          value={bookSearch}
          onChange={(e) => setBookSearch(e.target.value)}
          style={{
            width: '100%',
            maxWidth: '460px',
            padding: '12px 14px',
            border: '1px solid #ccc',
            borderRadius: '8px',
            marginBottom: '18px',
            boxSizing: 'border-box',
          }}
        />

        {loadingBooks && <p>Loading books...</p>}

        {!loadingBooks && filteredBooks.length === 0 && (
          <p>{bookSearch.trim() ? 'No matching books.' : 'No books found.'}</p>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '20px',
          }}
        >
          {filteredBooks.map((book) => (
            <div
              key={book.id}
              style={{
                border: '1px solid #e4ddd0',
                borderRadius: '12px',
                padding: '18px',
                backgroundColor: '#fcfaf6',
              }}
            >
              {book.coverUrl ? (
                <div
                  style={{
                    width: '100%',
                    height: '220px',
                    borderRadius: '10px',
                    marginBottom: '14px',
                    backgroundColor: '#f3eee4',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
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
                    height: '220px',
                    borderRadius: '10px',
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

              {editingBookId === book.id ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    style={{ padding: '10px', border: '1px solid #ccc', borderRadius: '8px' }}
                  />

                  <input
                    type="text"
                    value={editAuthor}
                    onChange={(e) => setEditAuthor(e.target.value)}
                    style={{ padding: '10px', border: '1px solid #ccc', borderRadius: '8px' }}
                  />

                  <input
                    type="text"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    style={{ padding: '10px', border: '1px solid #ccc', borderRadius: '8px' }}
                  />

                  <textarea
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    rows="3"
                    style={{
                      padding: '10px',
                      border: '1px solid #ccc',
                      borderRadius: '8px',
                      resize: 'vertical',
                    }}
                  />

                  <select
                    value={editMaterialType}
                    onChange={(e) => setEditMaterialType(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px',
                      border: '1px solid #ccc',
                      borderRadius: '8px',
                      backgroundColor: 'white',
                    }}
                  >
                    <option value="book">Book</option>
                    <option value="magazine">Magazine</option>
                    <option value="ebook">Ebook</option>
                  </select>

                  <input
                    type="number"
                    value={editTotalCopies}
                    onChange={(e) => setEditTotalCopies(e.target.value)}
                    style={{ padding: '10px', border: '1px solid #ccc', borderRadius: '8px' }}
                  />

                  <input
                    type="number"
                    value={editAvailableCopies}
                    onChange={(e) => setEditAvailableCopies(e.target.value)}
                    style={{ padding: '10px', border: '1px solid #ccc', borderRadius: '8px' }}
                  />

                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setEditSelectedImage(e.target.files[0])}
                    style={{ padding: '8px 0' }}
                  />

                  <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
                    <button
                      onClick={() => handleUpdateBook(book.id)}
                      style={{
                        padding: '10px 14px',
                        border: 'none',
                        borderRadius: '8px',
                        backgroundColor: '#2d3b2f',
                        color: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Save
                    </button>

                    <button
                      onClick={cancelEditing}
                      style={{
                        padding: '10px 14px',
                        border: 'none',
                        borderRadius: '8px',
                        backgroundColor: '#999999',
                        color: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <h3 style={{ marginTop: 0, marginBottom: '10px' }}>{book.title}</h3>
                  <p><strong>Type:</strong> {getMaterialTypeLabel(book.materialType || 'book')}</p>
                  <p><strong>Author:</strong> {book.author}</p>
                  <p><strong>Category:</strong> {book.category}</p>
                  <p><strong>Available:</strong> {book.availableCopies} / {book.totalCopies}</p>

                  <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                    <button
                      onClick={() => startEditing(book)}
                      style={{
                        padding: '10px 14px',
                        border: 'none',
                        borderRadius: '8px',
                        backgroundColor: '#8b6f47',
                        color: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Edit
                    </button>

                    <button
                      onClick={() => handleDeleteBook(book.id, book.title)}
                      style={{
                        padding: '10px 14px',
                        border: 'none',
                        borderRadius: '8px',
                        backgroundColor: '#a94442',
                        color: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}