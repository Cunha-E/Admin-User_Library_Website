import { useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore'
import { useNavigate } from 'react-router-dom'
import { auth, db } from '../Services/firebase'

export default function HomePage() {
  const [books, setBooks] = useState([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)

  const [recommendationLoading, setRecommendationLoading] = useState(true)
  const [topCategory, setTopCategory] = useState('')
  const [topAuthor, setTopAuthor] = useState('')
  const [popularRecommendations, setPopularRecommendations] = useState([])
  const [categoryRecommendations, setCategoryRecommendations] = useState([])
  const [authorRecommendations, setAuthorRecommendations] = useState([])

  const navigate = useNavigate()

  //texts dont amtter itll just be lowercase
  const normalizeText = (value) => {
    return value?.trim().toLowerCase() || ''
  }

  //Split genre so when admin says horror,fiction its both good for top genre
  const splitCategories = (value) => {
    if (!value) return []

    return value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
  }

  //Finds the most common category or author the user likes :)
  const getTopKey = (countsObject) => {
    const entries = Object.entries(countsObject)

    if (entries.length === 0) return ''

    entries.sort((a, b) => b[1] - a[1])
    return entries[0][0]
  }

  //Sorts books by how often they were borrowed, Popularity obviously, then if they are available then the title.
  const sortBooksByPopularity = (bookList, popularityCounts) => {
    return [...bookList].sort((a, b) => {
      const aPopularity = popularityCounts[a.id] || 0
      const bPopularity = popularityCounts[b.id] || 0

      if (aPopularity !== bPopularity) {
        return bPopularity - aPopularity
      }

      const aAvailable = a.availableCopies || 0
      const bAvailable = b.availableCopies || 0

      if (aAvailable !== bAvailable) {
        return bAvailable - aAvailable
      }

      return (a.title || '').localeCompare(b.title || '')
    })
  }

  useEffect(() => {
    //Loads the book catelogue when mainpage opens
    const fetchBooks = async () => {
      try {
        const querySnapshot = await getDocs(collection(db, 'books'))
        const bookList = querySnapshot.docs.map((docItem) => ({
          id: docItem.id,
          ...docItem.data(),
        }))
        setBooks(bookList)
      } catch (error) {
        setMessage('Failed to load books')
      } finally {
        setLoading(false)
      }
    }

    fetchBooks()
  }, [])

  useEffect(() => {
    // are you an admin or user
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user)

      if (!user) {
        setIsAdmin(false)
        return
      }

      try {
        const userRef = doc(db, 'users', user.uid)
        const userSnap = await getDoc(userRef)

        if (userSnap.exists() && userSnap.data().role === 'admin') {
          setIsAdmin(true)
        } else {
          setIsAdmin(false)
        }
      } catch (error) {
        setIsAdmin(false)
      }
    })

    return () => unsubscribe()
  }, [])

  useEffect(() => {
    //get the resrevations based on ur previous books
    const fetchRecommendations = async () => {
      if (books.length === 0) {
        setTopCategory('')
        setTopAuthor('')
        setPopularRecommendations([])
        setCategoryRecommendations([])
        setAuthorRecommendations([])
        setRecommendationLoading(false)
        return
      }

      setRecommendationLoading(true)

      try {
        const booksById = {}
        books.forEach((book) => {
          booksById[book.id] = book
        })

        const allLoansSnapshot = await getDocs(collection(db, 'loans'))

        const popularityCounts = {}
        allLoansSnapshot.docs.forEach((docItem) => {
          const loanData = docItem.data()

          if (loanData.bookId) {
            popularityCounts[loanData.bookId] =
              (popularityCounts[loanData.bookId] || 0) + 1
          }
        })

        let userLoans = []
        let userReservations = []

        if (currentUser) {
          const userLoansQuery = query(
            collection(db, 'loans'),
            where('userId', '==', currentUser.uid)
          )
          const userLoansSnapshot = await getDocs(userLoansQuery)
          userLoans = userLoansSnapshot.docs.map((docItem) => docItem.data())

          const userReservationsQuery = query(
            collection(db, 'reservations'),
            where('userId', '==', currentUser.uid)
          )
          const userReservationsSnapshot = await getDocs(userReservationsQuery)

          userReservations = userReservationsSnapshot.docs
            .map((docItem) => docItem.data())
            .filter((reservation) => reservation.status === 'active')
        }

        const borrowedBookIds = new Set(
          userLoans.map((loan) => loan.bookId).filter(Boolean)
        )

        const reservedBookIds = new Set(
          userReservations.map((reservation) => reservation.bookId).filter(Boolean)
        )

        const excludedBookIds = new Set([
          ...borrowedBookIds,
          ...reservedBookIds,
        ])

        const availableCandidateBooks = books.filter((book) => {
          return !excludedBookIds.has(book.id) && (book.availableCopies || 0) > 0
        })

        const categoryCounts = {}
        const authorCounts = {}

        userLoans.forEach((loan) => {
          const matchedBook = booksById[loan.bookId]

          if (matchedBook?.category) {
            const splitBookCategories = splitCategories(matchedBook.category)

            splitBookCategories.forEach((categoryName) => {
              categoryCounts[categoryName] = (categoryCounts[categoryName] || 0) + 1
            })
          }

          if (matchedBook?.author) {
            const authorKey = matchedBook.author.trim()
            authorCounts[authorKey] = (authorCounts[authorKey] || 0) + 1
          }
        })

        const favoriteCategory = getTopKey(categoryCounts)
        const favoriteAuthor = getTopKey(authorCounts)

        const popularList = sortBooksByPopularity(
          availableCandidateBooks,
          popularityCounts
        ).slice(0, 8)

        const categoryList = favoriteCategory
          ? sortBooksByPopularity(
              availableCandidateBooks.filter((book) => {
                const splitBookCategories = splitCategories(book.category)

                return splitBookCategories.some(
                  (categoryName) =>
                    normalizeText(categoryName) === normalizeText(favoriteCategory)
                )
              }),
              popularityCounts
            ).slice(0, 8)
          : []

        const authorList = favoriteAuthor
          ? sortBooksByPopularity(
              availableCandidateBooks.filter(
                (book) =>
                  normalizeText(book.author) === normalizeText(favoriteAuthor)
              ),
              popularityCounts
            ).slice(0, 8)
          : []

        setTopCategory(favoriteCategory)
        setTopAuthor(favoriteAuthor)
        setPopularRecommendations(popularList)
        setCategoryRecommendations(categoryList)
        setAuthorRecommendations(authorList)
      } catch (error) {
        console.log('Recommendation error:', error)
        setTopCategory('')
        setTopAuthor('')
        setPopularRecommendations([])
        setCategoryRecommendations([])
        setAuthorRecommendations([])
      } finally {
        setRecommendationLoading(false)
      }
    }

    fetchRecommendations()
  }, [books, currentUser])

  //Logout handler
  const handleLogout = async () => {
    await signOut(auth)
    navigate('/')
  }

  //Search bar for catelogue
  const filteredBooks = useMemo(() => {
    const search = searchTerm.trim().toLowerCase()

    if (!search) return books

    return books.filter((book) => {
      const title = book.title?.toLowerCase() || ''
      const author = book.author?.toLowerCase() || ''
      const category = book.category?.toLowerCase() || ''

      return (
        title.includes(search) ||
        author.includes(search) ||
        category.includes(search)
      )
    })
  }, [books, searchTerm])

  const showRecommendations = searchTerm.trim() === ''

  const renderBookCard = (book) => {
    return (
      <div
        key={book.id}
        onClick={() => navigate(`/book/${book.id}`)}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            navigate(`/book/${book.id}`)
          }
        }}
        style={{
          backgroundColor: 'white',
          padding: '14px',
          borderRadius: '16px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
          cursor: 'pointer',
          border: '1px solid #ece3d3',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {book.coverUrl ? (
          <div
            style={{
              width: '100%',
              height: '250px',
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
              height: '250px',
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

        <h2 style={{ marginTop: 0, marginBottom: '10px', fontSize: '19px' }}>
          {book.title}
        </h2>

        <p style={{ marginTop: 0, marginBottom: '8px' }}>
          <strong>Author:</strong> {book.author}
        </p>

        <p style={{ marginTop: 0, marginBottom: '12px' }}>
          <strong>Category:</strong> {book.category}
        </p>

        <div
          style={{
            display: 'inline-block',
            alignSelf: 'center',
            marginTop: '10px',
            padding: '7px 12px',
            borderRadius: '999px',
            backgroundColor: book.availableCopies > 0 ? '#dff0d8' : '#f8d7da',
            color: book.availableCopies > 0 ? '#2e7d32' : '#a94442',
            fontSize: '13px',
            fontWeight: '700',
            textAlign: 'center',
          }}
        >
          Available: {book.availableCopies} / {book.totalCopies}
        </div>
      </div>
    )
  }

  const renderRecommendationBlock = (title, subtitle, items, emptyMessage) => {
    return (
      <div
        style={{
          backgroundColor: '#fffaf2',
          borderRadius: '18px',
          padding: '20px',
          marginBottom: '22px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          border: '1px solid #eadfcd',
        }}
      >
        <h2 style={{ marginTop: 0, marginBottom: '6px' }}>{title}</h2>
        <p style={{ marginTop: 0, marginBottom: '18px', color: '#6a645b' }}>
          {subtitle}
        </p>

        {items.length === 0 ? (
          <p style={{ margin: 0, color: '#6a645b' }}>{emptyMessage}</p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: '18px',
              width: '100%',
            }}
          >
            {items.map((book) => renderBookCard(book))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      style={{
        padding: '26px',
        backgroundColor: '#f6f1e8',
        minHeight: '100vh',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          backgroundColor: '#fffaf2',
          borderRadius: '18px',
          padding: '20px',
          marginBottom: '18px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          border: '1px solid #eadfcd',
          width: '100%',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '20px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '34px' }}>Library Home</h1>
            <p style={{ marginTop: '10px', marginBottom: 0, color: '#5f5a52' }}>
              Browse available books in the COE892 library.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {isAdmin && (
              <button
                onClick={() => navigate('/admin')}
                style={{
                  padding: '10px 16px',
                  border: 'none',
                  borderRadius: '10px',
                  backgroundColor: '#6b4f2a',
                  color: 'white',
                  cursor: 'pointer',
                  fontWeight: '600',
                }}
              >
                Admin
              </button>
            )}

            <button
              onClick={() => navigate('/my-borrowed-books')}
              style={{
                padding: '10px 16px',
                border: 'none',
                borderRadius: '10px',
                backgroundColor: '#556b7b',
                color: 'white',
                cursor: 'pointer',
                fontWeight: '600',
              }}
            >
              My Borrowed Books
            </button>

            <button
              onClick={() => navigate('/my-reservations')}
              style={{
                padding: '10px 16px',
                border: 'none',
                borderRadius: '10px',
                backgroundColor: '#8b6f47',
                color: 'white',
                cursor: 'pointer',
                fontWeight: '600',
              }}
            >
              My Reservations
            </button>

            <button
              onClick={handleLogout}
              style={{
                padding: '10px 16px',
                border: 'none',
                borderRadius: '10px',
                backgroundColor: '#2d3b2f',
                color: 'white',
                cursor: 'pointer',
                fontWeight: '600',
              }}
            >
              Logout
            </button>
          </div>
        </div>
      </div>

      <div
        style={{
          backgroundColor: 'white',
          borderRadius: '16px',
          padding: '18px',
          marginBottom: '20px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
          border: '1px solid #ece3d3',
          width: '100%',
          boxSizing: 'border-box',
        }}
      >
        <input
          type="text"
          placeholder="Search by title, author, or category"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{
            width: '100%',
            maxWidth: '420px',
            padding: '14px 16px',
            border: '1px solid #d8d2c5',
            borderRadius: '10px',
            fontSize: '15px',
            outline: 'none',
            boxSizing: 'border-box',
            backgroundColor: '#fffdf9',
          }}
        />

        {!loading && !message && books.length > 0 && (
          <p style={{ marginTop: '14px', marginBottom: 0, color: '#6a645b' }}>
            Showing <strong>{filteredBooks.length}</strong> of <strong>{books.length}</strong> books
          </p>
        )}
      </div>

      {showRecommendations && (
        <>
          {recommendationLoading && (
            <div
              style={{
                backgroundColor: 'white',
                borderRadius: '16px',
                padding: '20px',
                marginBottom: '20px',
                border: '1px solid #ece3d3',
              }}
            >
              <p style={{ margin: 0 }}>Loading recommendations...</p>
            </div>
          )}

          {!recommendationLoading &&
            renderRecommendationBlock(
              'Popular Right Now',
              'Trending picks across the library.',
              popularRecommendations,
              'No popular books to show right now.'
            )}

          {!recommendationLoading &&
            topCategory &&
            renderRecommendationBlock(
              `More from your top category: ${topCategory}`,
              'Based on the category you borrow most often.',
              categoryRecommendations,
              'No available books match your top category right now.'
            )}

          {!recommendationLoading &&
            topAuthor &&
            renderRecommendationBlock(
              `More from your top author: ${topAuthor}`,
              'Based on the author you seem to enjoy most.',
              authorRecommendations,
              'No available books match your top author right now.'
            )}
        </>
      )}

      {loading && <p>Loading books...</p>}
      {message && <p>{message}</p>}

      {!loading && books.length === 0 && (
        <div
          style={{
            backgroundColor: 'white',
            padding: '24px',
            borderRadius: '14px',
            border: '1px solid #ece3d3',
          }}
        >
          <p style={{ margin: 0 }}>No books found.</p>
        </div>
      )}

      {!loading && books.length > 0 && filteredBooks.length === 0 && (
        <div
          style={{
            backgroundColor: 'white',
            padding: '24px',
            borderRadius: '14px',
            border: '1px solid #ece3d3',
          }}
        >
          <p style={{ margin: 0 }}>No matching books found.</p>
        </div>
      )}

      {!loading && filteredBooks.length > 0 && (
        <div style={{ marginBottom: '14px' }}>
          <h2 style={{ marginBottom: '6px' }}>All Books</h2>
          <p style={{ marginTop: 0, color: '#6a645b' }}>
            Browse the full collection.
          </p>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: '18px',
          width: '100%',
        }}
      >
        {filteredBooks.map((book) => renderBookCard(book))}
      </div>
    </div>
  )
}