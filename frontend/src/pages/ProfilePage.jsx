import { useEffect, useState } from "react";
import { api, getErrorMessage } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { LoadingState } from "../components/PageStates.jsx";

const emptyPasswords = { currentPassword: "", newPassword: "" };

export default function ProfilePage() {
  const { updateUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [passwords, setPasswords] = useState(emptyPasswords);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api("/users/me")
      .then(({ user }) => setProfile(user))
      .catch((requestError) => setError(getErrorMessage(requestError)));
  }, []);

  async function run(event, action) {
    event.preventDefault();
    setNotice("");
    setError("");
    try {
      setNotice(await action());
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function saveProfile() {
    const { user } = await api("/users/me", { method: "PATCH", body: { name: profile.name, bio: profile.bio } });
    setProfile(user);
    updateUser({ name: user.name });
    return "Your profile is saved.";
  }

  async function savePassword() {
    await api("/users/me/password", { method: "PUT", body: passwords });
    setPasswords(emptyPasswords);
    return "Your password is updated.";
  }

  if (!profile && !error) return <LoadingState label="Loading your profile…" />;

  const editProfile = (event) => setProfile({ ...profile, [event.target.name]: event.target.value });
  const editPassword = (event) => setPasswords({ ...passwords, [event.target.name]: event.target.value });

  return (
    <main className="dashboard-page profile-page">
      <h1>Your profile</h1>
      {notice && <div className="notice success-notice" role="status">{notice}</div>}
      {error && <div className="notice error-notice" role="alert">{error}</div>}
      {profile && (
        <>
          <form onSubmit={(event) => run(event, saveProfile)}>
            <h2>About you</h2>
            <label>
              Name
              <input name="name" required maxLength={80} value={profile.name} onChange={editProfile} />
            </label>
            <label>
              Email
              <input value={profile.email} disabled />
            </label>
            <label>
              Bio, shown to guests on your listings
              <textarea name="bio" rows={4} maxLength={500} value={profile.bio} onChange={editProfile} />
            </label>
            <button className="primary-button">Save profile</button>
          </form>
          <form onSubmit={(event) => run(event, savePassword)}>
            <h2>Change password</h2>
            <label>
              Current password
              <input name="currentPassword" type="password" autoComplete="current-password" required value={passwords.currentPassword} onChange={editPassword} />
            </label>
            <label>
              New password
              <input name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={passwords.newPassword} onChange={editPassword} />
            </label>
            <button className="primary-button">Update password</button>
          </form>
        </>
      )}
    </main>
  );
}
