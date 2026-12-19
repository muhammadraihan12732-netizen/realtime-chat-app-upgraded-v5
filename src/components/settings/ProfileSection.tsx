"use client";

import { useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { FormError } from "@/components/ui/FormError";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { useAuth, type Me } from "@/store/auth";
import { toast } from "@/store/toast";

export function ProfileSection() {
  const user = useAuth((s) => s.user)!;
  const setUser = useAuth((s) => s.setUser);
  const [name, setName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0);

  const dirty = name !== user.displayName || bio !== (user.bio ?? "") || phone !== (user.phone ?? "");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      setError("Nama wajib diisi.");
      return setErrorN((n) => n + 1);
    }
    setSaving(true);
    setError("");
    try {
      if (DEMO) setUser({ ...user, displayName: name.trim(), bio: bio.trim() || null, phone: phone.trim() || null });
      else setUser(await api<Me>("/users/me", { method: "PATCH", body: { displayName: name.trim(), bio: bio.trim() || null, phone: phone.trim() || null } }));
      toast.success("Profil disimpan");
    } catch (err) {
      setError(err instanceof ApiRequestError ? Object.values(err.fieldErrors())[0] ?? err.message : "Gagal menyimpan.");
      setErrorN((n) => n + 1);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="card space-y-4 p-5" noValidate>
      <h2 className="font-bold">Profil</h2>
      <div className="flex items-center gap-4">
        <Avatar name={name || user.displayName} size={64} online />
        <div className="muted text-sm">
          <p className="font-medium text-current">@{user.username}</p>
          <p>{user.email}{!user.emailVerified && " · belum terverifikasi"}</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="muted">Nama tampilan</span>
          <input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="muted">Telepon (opsional)</span>
          <input className="input" value={phone} maxLength={20} inputMode="tel" onChange={(e) => setPhone(e.target.value)} />
        </label>
      </div>
      <label className="block space-y-1 text-sm">
        <span className="muted">Bio ({bio.length}/280)</span>
        <textarea className="input min-h-20 resize-y" value={bio} maxLength={280} onChange={(e) => setBio(e.target.value)} />
      </label>
      <FormError message={error} n={errorN} />
      <SubmitButton type="submit" loading={saving} disabled={!dirty}>Simpan profil</SubmitButton>
    </form>
  );
}
