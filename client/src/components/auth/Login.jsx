import React, { useState } from "react";
import { loginUser } from "../../api/authAPI"; 
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useLanguage } from "../../i18n/LanguageContext";

function LoginUser({ onLoginSuccess }) {
    const { t } = useLanguage();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const location = useLocation();
    const navigate = useNavigate();
    const registrationMessage = location.state?.registrationMessage;
    const accountMessage = location.state?.accountMessage;

   const handleSubmit = async (e) => {
    e.preventDefault();
    setError(""); 
    setLoading(true);

    try {
        const response = await loginUser({ email, password });
        if (response.error) {
            setError(t(typeof response.error === "string" ? response.error : "Login failed. Please check your details."));
            return;
        }

        if (response && response.token) {
            const userData = {
                username: response.username,
                firstName: response.firstName,
                lastName: response.lastName,
                fullName: response.fullName,
                groupId: response.groupId,
                token: response.token,
                id: response.id,
                role: response.role,
                approvalStatus: response.approvalStatus,
                preferredLanguage: response.preferredLanguage
            };

            onLoginSuccess(userData); 
            if (response.role === "ADMIN" || response.role === "SUPER_ADMIN") {
                navigate("/admin/dashboard", { replace: true });
            }
        } else {
            setError(t("Invalid email or password."));
        }
    } catch (err) {
        console.error("Login Error:", err);
        setError(t("Login failed. Check your server connection."));
    } finally {
        setLoading(false);
    }
};

    return (
        <div className="auth-wrapper">
            <div className="form-container">
                <h4 className="form-title">{t("Sign In to Discussion Platform")}</h4>
                {registrationMessage && <p className="success-message" role="status">{registrationMessage}</p>}
                {accountMessage && <p className="error-message" role="alert">{t(accountMessage)}</p>}
                {location.state?.sessionExpired && <p className="error-message" role="alert">{t("Your session expired. Please sign in again.")}</p>}
                {error && <p className="error-message" role="alert">{error}</p>}
                <form onSubmit={handleSubmit}>
                    <input 
                        type="email" 
                        placeholder={t("Email")}
                        value={email} 
                        onChange={(e) => setEmail(e.target.value)} 
                        required 
                    />
                    <input 
                        type="password" 
                        placeholder={t("Password")}
                        value={password} 
                        onChange={(e) => setPassword(e.target.value)} 
                        required 
                    />
                    <button type="submit" disabled={loading}>
                        {t(loading ? "Signing in..." : "Sign In")}
                    </button>
                </form>
                <p className="auth-link">{t("Don't have an account?")} <Link to="/register">{t("Register here")}</Link></p>
            </div>
        </div>
    );
}

export default LoginUser;
























































































// import React, { useState } from "react";
// import { login } from "../../api/authAPI";

// function Login() {

//     const [email, setEmail] = useState("");
//     const [password, setPassword] = useState("");

//     const handleLogin = async (e) => {

//         e.preventDefault();

//         const data = await login({ email, password });

//         if (data.token) {

//             localStorage.setItem("token", data.token);
//             localStorage.setItem("user", JSON.stringify(data.user));

//             alert("Login successful");

//         } else {

//             alert(data.message);

//         }

//     };

//     return (

//         <form onSubmit={handleLogin}>

//             <h2>Login</h2>

//             <input
//                 placeholder="email"
//                 onChange={(e) => setEmail(e.target.value)}
//             />

//             <input
//                 type="password"
//                 placeholder="Password"
//                 onChange={(e) => setPassword(e.target.value)}
//             />

//             <button type="submit">Login</button>

//         </form>

//     );

// }

// export default Login;