import { createClient } from 'npm:@supabase/supabase-js@2.100.0';
import { reviewerEmail, usernameHint } from '../_shared/reviewer-login.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'POST required' }, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    // Cron uses a random Vault-held token. No caller may supply arbitrary user IDs for deletion.
    const cleanupToken = req.headers.get('x-cleanup-token');
    if (cleanupToken) {
      const { data: expired, error } = await admin.rpc('expired_order_reviewers', { cleanup_token: cleanupToken });
      if (error) return reply({ error: 'Cleanup authorization failed' }, 403);
      let deleted = 0;
      for (const row of expired || []) {
        const { data, error: lookupError } = await admin.auth.admin.getUserById(row.reviewer_id);
        if (lookupError || data.user?.app_metadata.account_type !== 'order_reviewer' || data.user.app_metadata.order_id !== row.order_id) continue;
        const { error: deleteError } = await admin.auth.admin.deleteUser(row.reviewer_id);
        if (!deleteError) deleted++;
      }
      return reply({ deleted, eligible: expired?.length || 0 });
    }
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return reply({ error: 'Sign in with the buyer company account' }, 401);
    const { data: identity, error: authError } = await admin.auth.getUser(token);
    if (authError || !identity.user) return reply({ error: 'Your session has expired. Sign in again.' }, 401);
    if (identity.user.app_metadata.account_type === 'order_reviewer') return reply({ error: 'Only business accounts can create reviewers' }, 403);
    if (Number(req.headers.get('Content-Length') || 0) > 4096) return reply({ error: 'Request too large' }, 413);
    const text = await req.text();
    if (text.length > 4096) return reply({ error: 'Request too large' }, 413);
    const { orderId, name, username, password } = JSON.parse(text);
    if (typeof orderId !== 'string' || !uuid.test(orderId) || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120 || typeof password !== 'string' || password.length < 12 || password.length > 128) return reply({ error: 'Enter a reviewer name and a password of 12–128 characters' }, 400);
    const { data: order, error: orderError } = await admin.from('exchanges').select('id,buyer_id,status,inspection').eq('id', orderId).single();
    if (orderError || order.buyer_id !== identity.user.id || order.status !== 'accepted' || order.inspection !== 'pending') return reply({ error: 'Only the buyer can create a reviewer after the seller accepts an order awaiting inspection' }, 403);
    const { data: existing, error: existingError } = await admin.from('order_reviewers').select('order_id').eq('order_id', orderId).maybeSingle();
    if (existingError) return reply({ error: 'Could not check the reviewer assignment' }, 503);
    if (existing) return reply({ error: 'This order already has its reviewer account' }, 409);
    // Older clients omit username. Keep the original ID format for those orders.
    const email = username === undefined ? `review-${orderId}@review.buy-products.local`
      : typeof username === 'string' ? reviewerEmail(username) : null;
    if (!email) return reply({ error: usernameHint }, 400);
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
      app_metadata: { account_type: 'order_reviewer', order_id: orderId, buyer_id: identity.user.id },
      user_metadata: { reviewer_name: name.trim(), company: identity.user.user_metadata.company || 'Buyer company' },
    });
    // Assignment is inserted by the Auth trigger in the same transaction, including the unique order constraint.
    if (username !== undefined && (createError?.code === 'email_exists' || createError?.code === 'user_already_exists')) {
      return reply({ error: 'That reviewer username is taken. Choose another username.' }, 409);
    }
    if (createError) return reply({ error: 'Could not create this reviewer. Refresh the order to check whether an account already exists, then try again.' }, 409);
    const reviewerId = created?.user?.id;
    if (!reviewerId) return reply({ error: 'No reviewer ID returned. Check this order before retrying.' }, 503);
    const { data: assignment, error: assignmentError } = await admin.from('order_reviewers')
      .select('order_id').eq('order_id', orderId).eq('buyer_id', identity.user.id)
      .eq('reviewer_id', reviewerId).maybeSingle();
    if (assignmentError || !assignment) {
      return reply({ error: 'Login created, but the order assignment could not be verified. Refresh Orders and contact support before creating another account.' }, 503);
    }
    return reply({ email, message: 'Reviewer created. Share the login ID and password securely with your company reviewer.' });
  } catch {
    return reply({ error: 'Could not process the request. Please try again.' }, 400);
  }
});
