import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const ROLE_DEFAULT_HOME = {
  admin: "/",
  head_teacher: "/",
  coordinator: "/",
  incharge: "/",
  executive: "/teachers",
};

/**
 * @param {JSX.Element} element - যে পেজটি ইউজার দেখতে চাচ্ছেন
 * @param {Array} allowedRoles - কোন কোন রোলের ইউজার এই পেজটি দেখতে পারবেন (ঐচ্ছিক)
 */
const ProtectedRoute = ({ element, allowedRoles }) => {
  const { isAuthenticated, user, isLoading, logout } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen px-4">
        <div className="text-center p-8 text-lg sm:text-xl font-bold text-indigo-500 animate-pulse">
          Loading user session...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    const fallbackHome = ROLE_DEFAULT_HOME[user?.role];
    if (fallbackHome && fallbackHome !== location.pathname) {
      return <Navigate to={fallbackHome} replace />;
    }

    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-4 text-center">
        <h1 className="text-3xl sm:text-4xl font-black text-rose-600 mb-2">
          Access Denied
        </h1>
        <p className="text-slate-600 font-medium max-w-md text-sm sm:text-base">
          আপনার এই পেজটি দেখার অনুমতি নেই (Role: {user?.role || "Unknown"})।
        </p>
        <button
          type="button"
          onClick={logout}
          className="mt-5 min-h-[44px] px-5 py-2.5 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition"
        >
          লগ আউট করুন
        </button>
      </div>
    );
  }

  return element;
};

export default ProtectedRoute;
