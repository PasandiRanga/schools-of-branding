import { useEffect, useState, type FormEvent } from "react";
import { supabase, errorMessage, type Profile } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";

export default function AdminTeam() {
  const { user } = useAuth();
  const [admins, setAdmins] = useState<Profile[]>([]);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = () =>
    supabase.from("profiles").select("*").eq("role", "admin").order("full_name").then(({ data }) => setAdmins(data ?? []));

  useEffect(() => {
    load();
  }, []);

  async function setRole(target: string, role: "admin" | "member") {
    setMsg(null);
    const { error } = await supabase.rpc("set_user_role", { p_email: target, p_role: role });
    if (error) setMsg({ kind: "error", text: errorMessage(error) });
    else {
      setMsg({ kind: "ok", text: role === "admin" ? `${target} is now an admin.` : `${target} is no longer an admin.` });
      setEmail("");
      load();
    }
  }

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim()) setRole(email.trim().toLowerCase(), "admin");
  };

  return (
    <div className="app-page--mid">
      <h1 className="app-title">Admins</h1>
      <p className="app-sub">Admins can create events, register customers, record payments and scan passes.</p>
      {msg && <div className={`alert alert-${msg.kind}`} style={{ marginTop: "1rem" }}>{msg.text}</div>}

      <form className="card" style={{ marginTop: "1.4rem" }} onSubmit={add}>
        <h2>Add an admin</h2>
        <p className="muted small" style={{ marginBottom: "0.8rem" }}>
          First send them this link to create a staff account: <strong className="break">{`${window.location.origin}/signup`}</strong>.
          Once they've confirmed their email, add that email here.
        </p>
        <div className="row">
          <div className="field" style={{ flex: "1 1 220px", margin: 0 }}>
            <input type="email" placeholder="team-member@email.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
          </div>
          <button className="btn btn-primary btn-sm">Make admin</button>
        </div>
      </form>

      <div className="table-wrap" style={{ marginTop: "1.2rem" }}>
        <table className="table table--cards">
          <thead><tr><th>Name</th><th>Email</th><th></th></tr></thead>
          <tbody>
            {admins.map((a) => (
              <tr key={a.id}>
                <td>{a.full_name || "No name"}</td>
                <td data-label="Email">{a.email}</td>
                <td>
                  {a.id === user?.id ? (
                    <span className="muted small">You</span>
                  ) : (
                    <button className="btn btn-danger btn-xs" onClick={() => confirm(`Remove admin access for ${a.email}?`) && setRole(a.email!, "member")}>
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
