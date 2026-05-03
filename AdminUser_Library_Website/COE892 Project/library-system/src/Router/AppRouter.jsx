import { BrowserRouter, Routes, Route } from 'react-router-dom'
import LoginPage from '../Pages/LoginPage'
import SignupPage from '../Pages/SignupPage'
import HomePage from '../Pages/HomePage'
import BookDetailsPage from '../Pages/BookDetailsPage'
import MyReservationsPage from '../Pages/MyReservationsPage'
import MyBorrowedBooksPage from '../Pages/MyBorrowedBooksPage'
import AdminPage from '../Pages/AdminPage'
import ProtectedRoute from '../Components/ProtectedRoute'
import PublicRoute from '../Components/PublicRoute'
import AdminRoute from '../Components/AdminRoute'

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            <PublicRoute>
              <LoginPage />
            </PublicRoute>
          }
        />

        <Route
          path="/signup"
          element={
            <PublicRoute>
              <SignupPage />
            </PublicRoute>
          }
        />

        <Route
          path="/home"
          element={
            <ProtectedRoute>
              <HomePage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/book/:id"
          element={
            <ProtectedRoute>
              <BookDetailsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/my-reservations"
          element={
            <ProtectedRoute>
              <MyReservationsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/my-borrowed-books"
          element={
            <ProtectedRoute>
              <MyBorrowedBooksPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin"
          element={
            <AdminRoute>
              <AdminPage />
            </AdminRoute>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}