import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Search,
  Users,
  X,
} from 'lucide-react';
import { api, ROLE_LABELS, setAuthToken } from '../lib/api.ts';
import type { AuthSession, AuthStatusResponse, LoginUserOption } from '../types.ts';

interface AuthScreenProps {
  authStatus: AuthStatusResponse;
  onAuthenticated: (session: AuthSession) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ authStatus, onAuthenticated }) => {
  const loginUsers = authStatus.loginUsers ?? [];

  const [selectedUserId, setSelectedUserId] = useState<string>(() => {
    if (loginUsers.length === 1) return loginUsers[0].id;
    return '';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const comboboxRef = useRef<HTMLDivElement>(null);

  const selectedUser: LoginUserOption | undefined = useMemo(
    () => loginUsers.find((u) => u.id === selectedUserId),
    [loginUsers, selectedUserId],
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return loginUsers;
    return loginUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        ROLE_LABELS[u.role].toLowerCase().includes(q),
    );
  }, [loginUsers, searchQuery]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectUser = (user: LoginUserOption) => {
    setSelectedUserId(user.id);
    setSearchQuery('');
    setPassword('');
    setConfirmPassword('');
    setError(null);
    setDropdownOpen(false);
  };

  const handleClearSelection = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedUserId('');
    setSearchQuery('');
    setPassword('');
    setConfirmPassword('');
    setError(null);
    setDropdownOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedUser) {
      setError('Selecciona un usuario de la lista para continuar.');
      setDropdownOpen(true);
      return;
    }

    setLoading(true);
    try {
      let session: AuthSession;

      if (!selectedUser.requiresPassword) {
        session = await api.advisorAccess();
      } else if (selectedUser.needsPasswordSetup) {
        if (!password) {
          setError('Crea una contraseña para activar tu cuenta.');
          setLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setError('Las contraseñas no coinciden.');
          setLoading(false);
          return;
        }
        session = await api.setupFirstPassword(selectedUser.id, password);
      } else {
        if (!password) {
          setError('Ingresa tu contraseña.');
          setLoading(false);
          return;
        }
        session = await api.login({ userId: selectedUser.id }, password);
      }

      setAuthToken(session.token);
      onAuthenticated(session);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-between px-6 py-10">
      <div className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          {/* Brand header */}
          <div className="flex items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-3 min-w-0">
              {authStatus.logoUrl && (
                <img
                  src={authStatus.logoUrl}
                  alt={authStatus.platformTitle}
                  referrerPolicy="no-referrer"
                  className="h-9 w-auto max-w-[120px] object-contain shrink-0"
                />
              )}
              <span className="font-display text-base font-bold tracking-tight text-slate-900 truncate">
                {authStatus.platformTitle}
              </span>
            </div>
            <span className="text-xs text-slate-500 shrink-0">
              {authStatus.storageMode === 'github' ? 'GitHub API' : 'Base local'}
            </span>
          </div>

          <div className="pb-4 mb-6 border-b border-slate-200 text-center">
            <h1 className="font-display text-lg font-bold tracking-wide text-slate-900 uppercase">
              Ingreso Seguro al Sistema
            </h1>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Searchable User / Profile Selector */}
            <div ref={comboboxRef} className="relative">
              <label
                htmlFor="user-selector-input"
                className="block text-xs font-bold tracking-wide text-slate-700 uppercase mb-2"
              >
                Seleccionar Usuario / Perfil
              </label>

              <div
                onClick={() => setDropdownOpen(true)}
                className={`relative flex items-center rounded-xl border bg-white transition-colors ${
                  dropdownOpen
                    ? 'border-blue-600 ring-2 ring-blue-600/15'
                    : 'border-slate-300 hover:border-slate-400'
                }`}
              >
                <Search className="w-4 h-4 text-slate-400 ml-3.5 shrink-0 pointer-events-none" />

                {selectedUser && !dropdownOpen ? (
                  <button
                    type="button"
                    id="user-selector-input"
                    onClick={() => setDropdownOpen(true)}
                    className="w-full text-left px-3 py-2.5 text-sm text-slate-900 font-medium truncate cursor-pointer focus:outline-none"
                  >
                    {selectedUser.name}{' '}
                    <span className="text-slate-500 font-normal">
                      · {ROLE_LABELS[selectedUser.role]}
                    </span>
                  </button>
                ) : (
                  <input
                    id="user-selector-input"
                    type="text"
                    value={searchQuery}
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setDropdownOpen(true);
                    }}
                    placeholder={
                      selectedUser
                        ? `${selectedUser.name} (${ROLE_LABELS[selectedUser.role]})`
                        : 'Seleccione su usuario...'
                    }
                    className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                    autoComplete="off"
                  />
                )}

                {selectedUser && (
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    aria-label="Cambiar usuario"
                    className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  aria-label="Abrir lista de usuarios"
                  className="pr-3 pl-1 py-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>

              {dropdownOpen && (
                <div className="absolute left-0 right-0 mt-1.5 z-30 max-h-64 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100">
                  {filteredUsers.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-slate-500 text-center">
                      No se encontraron usuarios con ese criterio.
                    </div>
                  ) : (
                    filteredUsers.map((u) => {
                      const isSelected = u.id === selectedUserId;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => handleSelectUser(u)}
                          className={`w-full px-4 py-2.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                            isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {u.name}
                            </div>
                            <div className="text-xs text-slate-500 truncate mt-0.5">
                              {u.requiresPassword ? (
                                <>
                                  <span className="font-mono">{u.username}</span>
                                  {u.needsPasswordSetup && (
                                    <span className="text-blue-700 font-medium">
                                      {' '}
                                      · Primer ingreso (crear clave)
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span>Sin contraseña · Solo lectura</span>
                              )}
                            </div>
                          </div>
                          <span className="text-xs font-medium text-slate-600 shrink-0">
                            {ROLE_LABELS[u.role]}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Dynamic Password / First-Time Setup / Advisor Direct Access */}
            {selectedUser && !selectedUser.requiresPassword ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-xs text-slate-600 leading-relaxed">
                <div className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-blue-700" />
                  <span>Acceso directo de Asesor Comercial</span>
                </div>
                Consulta el horario sencillo del mes, las tablas de objetivos y la gráfica de avances sin necesidad de contraseña.
              </div>
            ) : selectedUser?.needsPasswordSetup ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-950 leading-relaxed">
                  <div className="font-semibold flex items-center gap-1.5 mb-0.5">
                    <KeyRound className="w-3.5 h-3.5 text-blue-700" />
                    <span>Primer ingreso detectado</span>
                  </div>
                  Este usuario aún no tiene contraseña. Crea tu clave personal ahora (cualquier tipo y cantidad de dígitos).
                </div>

                <div>
                  <label
                    htmlFor="first-pass"
                    className="block text-xs font-bold tracking-wide text-slate-700 uppercase mb-2"
                  >
                    Crear Contraseña
                  </label>
                  <div className="relative">
                    <input
                      id="first-pass"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Escribe tu nueva contraseña"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-4 pr-10 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="first-pass-confirm"
                    className="block text-xs font-bold tracking-wide text-slate-700 uppercase mb-2"
                  >
                    Confirmar Contraseña
                  </label>
                  <div className="relative">
                    <input
                      id="first-pass-confirm"
                      type={showConfirm ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repite tu contraseña"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-4 pr-10 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm(!showConfirm)}
                      aria-label={showConfirm ? 'Ocultar confirmación' : 'Ver confirmación'}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="login-pass"
                  className="block text-xs font-bold tracking-wide text-slate-700 uppercase mb-2"
                >
                  Contraseña
                </label>
                <div className="relative">
                  <input
                    id="login-pass"
                    type={showPassword ? 'text' : 'password'}
                    required={Boolean(selectedUser)}
                    disabled={!selectedUser}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={selectedUser ? '••••••••' : 'Selecciona primero un usuario'}
                    className="w-full rounded-xl border border-slate-300 bg-white pl-4 pr-10 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    disabled={!selectedUser}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !selectedUser}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {selectedUser?.needsPasswordSetup ? (
                <KeyRound className="w-4 h-4 shrink-0" />
              ) : selectedUser && !selectedUser.requiresPassword ? (
                <Users className="w-4 h-4 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 shrink-0" />
              )}
              <span>
                {loading
                  ? 'Ingresando...'
                  : selectedUser?.needsPasswordSetup
                    ? 'Crear contraseña e ingresar'
                    : selectedUser && !selectedUser.requiresPassword
                      ? 'Ingresar como Asesor de Ventas'
                      : 'Ingresar'}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </form>
        </div>
      </div>

      <footer className="mt-8 text-center text-xs text-slate-500">
        {authStatus.footerText || 'Desarrollado por G. I.'}
      </footer>
    </div>
  );
};
