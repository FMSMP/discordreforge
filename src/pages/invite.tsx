import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useStore } from '../store';
import { Button, ServerIcon, ReforgeLogo, Spinner } from '../components/ui';

export function InviteJoinPage() {
  const { code } = useParams();
  const nav = useNavigate();
  const user = useStore((s) => s.user);
  const booted = useStore((s) => s.booted);
  const refreshServer = useStore((s) => s.refreshServer);
  const [invite, setInvite] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState<string | null>(null);

  useEffect(() => {
    api(`/invites/${code}`).then((r) => setInvite(r.invite)).catch((e) => setError(e.message));
  }, [code]);

  const join = async () => {
    setBusy(true);
    try {
      const res = await api<{ server_id: string; already_member?: boolean }>(`/invites/${code}/join`, 'POST', {});
      if (!res.already_member) await refreshServer(res.server_id);
      setJoined(res.server_id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-rail px-4" style={{ height: '100vh' }}>
      <div className="w-full max-w-[400px] animate-slide-up">
        <div className="mb-4 flex justify-center"><ReforgeLogo size={44} /></div>
        <div className="rounded-md bg-modal p-8 text-center shadow-2xl">
          {error ? (
            <>
              <div className="mb-2 text-[20px] font-bold text-txt-head">Invite error</div>
              <div className="text-[15px] text-txt-muted">{error}</div>
              <Link to="/channels/@me"><Button className="mt-5 w-full" variant="secondary">Back to the app</Button></Link>
            </>
          ) : !invite ? (
            <div className="flex justify-center py-4"><Spinner /></div>
          ) : (
            <>
              <div className="mx-auto h-16 w-16 overflow-hidden rounded-[16px]">
                <ServerIcon server={invite.server} size={64} />
              </div>
              <div className="mt-3 text-[13px] font-semibold uppercase tracking-wide text-txt-muted">
                {invite.already_member ? 'You were invited to' : 'You have been invited to join'}
              </div>
              <div className="mt-1 text-[24px] font-bold text-txt-head">{invite.server.name}</div>
              {invite.server.description && <div className="mt-1 text-[14px] text-txt-muted">{invite.server.description}</div>}
              <div className="mt-3 text-[13px] text-txt-muted">{invite.member_count} member{invite.member_count === 1 ? '' : 's'}{invite.channel ? ` · invited to #${invite.channel.name}` : ''}</div>
              {!user || !booted ? (
                <Button className="mt-5 w-full" size="lg" onClick={() => nav('/login')}>Log in to accept</Button>
              ) : joined ? (
                <Button className="mt-5 w-full" size="lg" onClick={() => nav(`/channels/${joined}`)}>Open server</Button>
              ) : (
                <Button className="mt-5 w-full" size="lg" disabled={busy} onClick={join}>
                  {busy ? 'Joining…' : invite.already_member ? 'Go to server' : 'Accept Invite'}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
