
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Login() {

  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function handleLogin(e) {
    e.preventDefault();

    const success = await login(email, password);

    if (success) {
      navigate("/");
    } else {
      alert("Invalid login credentials");
    }
  }

  return (
    <div style={{
      minHeight: "100vh",
      display: "grid",
      placeItems: "center",
      background: "#eaf5ff"
    }}>

      <form
        onSubmit={handleLogin}
        style={{
          background: "white",
          padding: 40,
          borderRadius: 15,
          width: "min(90%, 380px)"
        }}
      >
        <h1 style={{ color: "#3696e5" }}>BlueLedger.</h1>

        <h2 style={{ marginTop: 25 }}>Welcome Back</h2>

        <p style={{ color: "#8294a8", margin: "10px 0 25px" }}>
          Login to your business account.
        </p>

        <label>Email Address</label>
        <input
          type="email"
          required
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="Enter email"
          style={inputStyle}
        />

        <label>Password</label>
        <input
          type="password"
          required
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Enter password"
          style={inputStyle}
        />

        <button className="primary-button" style={{
          width: "100%",
          justifyContent: "center",
          marginTop: 20
        }}>
          Login
        </button>
      </form>
    </div>
  );
}

const inputStyle = {
  display: "block",
  width: "100%",
  padding: 13,
  border: "1px solid #e6edf4",
  borderRadius: 8,
  margin: "10px 0 20px",
  outline: "none"
};
