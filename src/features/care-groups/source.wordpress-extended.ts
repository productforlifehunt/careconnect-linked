import { readLinkedCCTRows } from "@/features/shared/cct-rows";
import { wordpressFetch, wordpressCCTFetch } from "@/features/shared/wordpress-client";
import { getStoredWPUser } from "@/services/wp-auth";
import { fetchMyAppUserName } from "@/features/profile/app-user-name";
import { T, R } from "@/integrations/wp-schema";
import { fetchWPUserSafe } from "@/features/cared-ones/source.wordpress-extended";
import {
  fetchAppProfileRowsForUsers,
  fetchWPUserPublicProfile,
  fetchWPUserPublicProfilesBatch,
} from "@/features/shared/wp-users";
import { APP_PROFILE_F } from "@/features/shared/app-profile-fields";
import { appAvatarUrl } from "@/features/shared/app-avatar";
import {
  encodeRel72Meta,
  decodeRel72Meta,
  encodeRel75Meta,
  decodeRel75Meta,
  type InvitationStatus,
} from "./rel-meta";

// Live JetEngine relations (per data bible)
const REL_GROUP_MEMBER = R.careGroupMembers;          // care_group → users
const REL_GROUP_GALLERY = R.careGroupGalleries;         // care_group → care_group_gallery
const REL_GROUP_SUBGROUP = R.careGroupPrivateMemberGroups;        // care_group → care_group_private_member_group
const REL_GROUP_POST = R.careGroupPosts;            // care_group → care_group_not_too_special_post
const REL_SUBGROUP_MEMBERS = R.privateMemberGroupMembers;      // care_group_private_member_group → users
const REL_GROUP_INVITE = R.careGroupInvites;         // care_group → care_group_invite

// ─── Opaque field codes (bible) ──────────────────────────────
const F_POST = T.careGroupPost.f;       // 202. care group post
const F_INVITE = T.careGroupInvite.f;    // 200. care group invite link
const O_INVITE = T.careGroupInvite.opt;
const F_GALLERY = T.careGroupGallery.f;    // 203. care group gallery
const F_SUBGROUP = T.careGroupPrivateMemberGroup.f;   // 201. private member group
const F_GROUP = T.careGroup.f;            // 199. care group
const O_GROUP = T.careGroup.opt;
const YES = "b55";
const NO = "b56";

// Post type option codes — CCT 202 a55: b55=discussion, b56=announcement, b57=wish
const POST_TYPE_CODE: Record<string, string> = { discussion: "b55", announcement: "b56", wish: "b57" };
const POST_TYPE_LABEL: Record<string, string> = { b55: "discussion", b56: "announcement", b57: "wish" };

function isYesCode(v: unknown): boolean {
  if (v === true) return true;
  if (typeof v === "string") {
    const s = v.toLowerCase();
    return s === "b55" || s === "yes" || s === "1" || s === "true";
  }
  return false;
}

/** REL 72 meta — opaque-code only (dictionary). */
const memberMeta = encodeRel72Meta;

function normalizeWpObjectId(value: string | number | null | undefined): number {
  return Number(String(value ?? "").replace(/^wp-/, ""));
}

function normalizeMetaList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === "string") return value.split(",").map((s) => s.trim()).filter(Boolean);
  return [];
}

async function fetchRelatedCctItems(relationId: number, parentId: string, cctSlug: string): Promise<any[]> {
  const normalizedParentId = normalizeWpObjectId(parentId);
  if (!normalizedParentId) return [];
  const rels = await wordpressFetch<any[]>(`jet-rel/${relationId}/children/${normalizedParentId}`);
  if (!Array.isArray(rels) || rels.length === 0) return [];
  const childIds = rels.map((r: any) => String(r.child_object_id || "")).filter(Boolean);
  // Only this group's own rows, by ID in one JetEngine IN read — never the whole CCT.
  const items = await readLinkedCCTRows(cctSlug, childIds);
  return items.filter(Boolean);
}

// ─── Care Group Posts (CCT 76) ──────────────────────────────
export async function fetchCareGroupPostsWordPress(groupId: string, type?: string | undefined): Promise<any[]> {
  try {
    const posts = await fetchRelatedCctItems(REL_GROUP_POST, groupId, "care_group_post");
    if (!Array.isArray(posts)) return [];
    const normalizeType = (raw: any): string => {
      const v = Array.isArray(raw) ? (raw[0] || "") : (raw || "");
      return POST_TYPE_LABEL[String(v)] || String(v) || "discussion";
    };
    const myId = getStoredWPUser()?.user_id ? Number(getStoredWPUser()!.user_id) : 0;
    const notYetDue = (p: any): boolean => {
      const raw = p[F_POST.SCHEDULED_AT];
      if (!raw) return false;
      const due = Date.parse(String(raw).replace(" ", "T"));
      if (!Number.isFinite(due)) return false;
      return due > Date.now();
    };
    return posts
      .filter((p: any) => !type || normalizeType(p[F_POST.TYPE]) === type)
      // a59 scheduled_at in the future = not published yet; only its author sees it.
      .filter((p: any) => !notYetDue(p) || Number(p.cct_author_id || p.author_id) === myId)
      // Newest first, deterministic: relation order is not guaranteed.
      .sort((a: any, b: any) => {
        const ta = Date.parse(a.created_at || "") || 0;
        const tb = Date.parse(b.created_at || "") || 0;
        if (tb !== ta) return tb - ta;
        return Number(b.id || b._ID || 0) - Number(a.id || a._ID || 0);
      })
      .map((p: any) => ({
        id: p.id,
        group_id: groupId,
        author_id: p.author_id || null,
        type: normalizeType(p[F_POST.TYPE]),
        title: p[F_POST.TITLE] || null,
        content: p[F_POST.CONTENT] || null,
        is_pinned: isYesCode(p[F_POST.IS_PINNED]),
        scheduled_at: p[F_POST.SCHEDULED_AT] || null,
        is_scheduled: notYetDue(p),
        created_at: p.created_at,
        updated_at: p.updated_at || p.created_at,
        author: p.author_id ? { id: p.author_id, full_name: null, avatar_url: null } : null,
      }));
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function createGroupPostWordPress(post: { group_id: string; content: string; type?: string | undefined; title?: string | undefined; scheduled_at?: string | null | undefined }): Promise<string | null> {
  const created = await wordpressCCTFetch<any>(T.careGroupPost.slug, {
    method: "POST",
    body: {
      [F_POST.TITLE]: post.title || post.content.substring(0, 50),
      [F_POST.CONTENT]: post.content,
      [F_POST.TYPE]: POST_TYPE_CODE[post.type || "discussion"] || "b55",
      [F_POST.IS_PINNED]: NO,
      [F_POST.SCHEDULED_AT]: post.scheduled_at || "",
    },
  });
  const groupId = normalizeWpObjectId(post.group_id);
  const postId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  if (groupId && postId) {
    await wordpressFetch(`jet-rel/${REL_GROUP_POST}`, {
      method: "POST",
      body: { parent_id: groupId, child_id: postId, context: "child", store_items_type: "update" },
    });
  }

  // Notify group members — non-blocking, never fails the post.
  if (groupId && postId) {
    try {
      const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/children/${groupId}`);
      const memberIds = Array.isArray(rels) ? rels.map((r: any) => r.child_object_id).filter(Boolean) : [];
      const { notifyGroupPost } = await import("@/features/notifications/notify-events");
      await notifyGroupPost(
        memberIds,
        String(groupId),
        post.title || post.content.substring(0, 50),
        (post.type || "discussion") === "announcement",
      );
    } catch { /* non-blocking */ }
  }

  return postId ? String(postId) : null;
}

export async function updateGroupPostWordPress(id: string, updates: { content?: string | undefined; title?: string | undefined; is_pinned?: boolean | undefined; type?: string | undefined; scheduled_at?: string | null | undefined }): Promise<void> {
  const body: Record<string, any> = {};
  if (updates.content !== undefined) body[F_POST.CONTENT] = updates.content;
  if (updates.title !== undefined) body[F_POST.TITLE] = updates.title;
  if (updates.is_pinned !== undefined) body[F_POST.IS_PINNED] = updates.is_pinned ? YES : NO;
  if (updates.type !== undefined) body[F_POST.TYPE] = POST_TYPE_CODE[updates.type] || updates.type;
  if (updates.scheduled_at !== undefined) body[F_POST.SCHEDULED_AT] = updates.scheduled_at || "";
  await wordpressCCTFetch(T.careGroupPost.slug, { id, method: "PUT", body });
}

export async function deleteGroupPostWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(T.careGroupPost.slug, { id, method: "DELETE" });
}

// ─── Group Settings (CCT 199 — care_group) ──────────────────
export async function updateCareGroupWordPress(id: string, updates: {
  name?: string | undefined;
  description?: string | undefined;
  is_private?: boolean | undefined;
  is_active?: boolean | undefined;
  bubbles_allowed?: boolean | undefined;
}): Promise<void> {
  const body: Record<string, any> = {};
  if (updates.name !== undefined) body[F_GROUP.NAME] = updates.name;
  if (updates.description !== undefined) body[F_GROUP.DESCRIPTION] = updates.description;
  if (updates.is_private !== undefined) {
    body[F_GROUP.GROUP_TYPE] = updates.is_private ? O_GROUP.GROUP_TYPE.PRIVATE : O_GROUP.GROUP_TYPE.PUBLIC;
  }
  if (updates.is_active !== undefined) {
    body[F_GROUP.STATUS] = updates.is_active ? O_GROUP.STATUS.ACTIVE : O_GROUP.STATUS.NO;
  }
  if (updates.bubbles_allowed !== undefined) {
    body[F_GROUP.MEMBERS_CAN_USE_BUBBLES] = updates.bubbles_allowed ? O_GROUP.MEMBERS_CAN_USE_BUBBLES.YES : O_GROUP.MEMBERS_CAN_USE_BUBBLES.NO;
  }
  await wordpressCCTFetch(T.careGroup.slug, { id, method: "PUT", body });
}

export async function deleteCareGroupWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(T.careGroup.slug, { id, method: "DELETE" });
}

// ─── Invitations ────────────────────────────────────────────
// Dictionary source of truth: invitation state lives on Rel 72 meta, not a separate CCT.

/** Group display name (best-effort, only used for notification copy). */
async function groupNameOf(groupId: string | number): Promise<string> {
  try {
    const g = await wordpressCCTFetch<any>(T.careGroup.slug, { id: String(groupId) });
    return g?.[T.careGroup.f.NAME] || g?.name || "your care group";
  } catch {
    return "your care group";
  }
}

/** Owner/admin user ids of a group, from Rel 72 meta (notification routing). */
async function groupAdminIds(groupId: number): Promise<number[]> {
  try {
    const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/children/${groupId}`);
    return (Array.isArray(rels) ? rels : [])
      .filter((r: any) => {
        const m = decodeRel72Meta(r?.meta);
        return m.memberTypes.includes("owner") || m.memberTypes.includes("admin");
      })
      .map((r: any) => Number(r.child_object_id))
      .filter((n) => Number.isFinite(n) && n > 0);
  } catch {
    return [];
  }
}

/**
 * Every invitation hands out the group's one link (<origin>/group/<id>).
 * The system recognises the person, not the link:
 *  - an app user gets a pending Rel 223 row carrying the invited role (a56)
 *    and sees "accept" when they open the group link;
 *  - an outside email address gets the group link, plus the join code written
 *    in the email text (never inside the link). They join as a normal member.
 */
export async function inviteToGroupWordPress(
  groupId: string,
  userIdOrEmail: string,
  invitedAs: InvitedAs = "normal group member",
): Promise<{ url: string; email: "sent" | "skipped" | "failed" }> {
  const isEmail = userIdOrEmail.includes("@");
  const normalizedGroupId = normalizeWpObjectId(groupId);
  if (!normalizedGroupId) throw new Error("Invalid care group");
  const childId = isEmail ? 0 : normalizeWpObjectId(userIdOrEmail);
  if (!isEmail && !childId) throw new Error("Invalid user");

  const { careGroupLink } = await import("@/features/care-groups/join-link");
  const url = careGroupLink(window.location.origin, normalizedGroupId);
  const group = await wordpressCCTFetch<any>(T.careGroup.slug, { id: String(normalizedGroupId) }).catch(() => null);
  const groupName = group?.[F_GROUP.NAME] || "your care group";

  let emailResult: "sent" | "skipped" | "failed" = "skipped";
  if (childId) {
    const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/children/${normalizedGroupId}`);
    const existing = (Array.isArray(rels) ? rels : []).find((r: any) => Number(r.child_object_id) === childId);
    if (existing && decodeRel72Meta(existing.meta).invitationStatus === "accepted") {
      throw new Error("This person is already in the group.");
    }
    const memberType = invitedAs === "owner" ? "owner" : invitedAs === "admin" ? "admin" : "nothing special";
    await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
      method: "POST",
      body: {
        parent_id: normalizedGroupId,
        child_id: childId,
        context: "child",
        store_items_type: "update",
        meta: memberMeta({ memberTypes: [memberType], memberRoles: ["nothing special"], invitationStatus: "pending" }),
      },
    });
    try {
      const { notifyGroupInvite } = await import("@/features/notifications/notify-events");
      await notifyGroupInvite(childId, groupName, url);
    } catch { /* best-effort */ }
  } else {
    try {
      const { sendGroupInviteEmail } = await import("@/features/notifications/invite-email");
      const code = (await groupJoinCodes(normalizedGroupId).catch(() => [])).find((c) => c.is_active && c.invited_as === "normal group member")?.join_code || "";
      emailResult = (await sendGroupInviteEmail(userIdOrEmail, groupName, url, code)) ? "sent" : "failed";
    } catch { emailResult = "failed"; }
  }
  return { url, email: emailResult };
}


export async function fetchGroupInvitationsWordPress(groupId: string): Promise<any[]> {
  try {
    const normalizedGroupId = normalizeWpObjectId(groupId);
    const rels = await wordpressFetch<any[]>(
      `jet-rel/${REL_GROUP_MEMBER}/children/${normalizedGroupId}`,
    );
    const pending = (Array.isArray(rels) ? rels : []).filter(
      (r: any) => decodeRel72Meta(r?.meta).invitationStatus === "pending",
    );
    const missingNames = pending
      .filter((r) => !decodeRel72Meta(r?.meta).displayName)
      .map((r) => Number(r.child_object_id))
      .filter((id) => Number.isFinite(id) && id > 0);
    const profiles = await fetchWPUserPublicProfilesBatch(missingNames);
    return pending.map((r: any) => {
      const decoded = decodeRel72Meta(r?.meta);
      const name =
        decoded.displayName ||
        profiles.profiles.get(Number(r.child_object_id))?.full_name ||
        "";
      return {
        id: `${normalizedGroupId}:${r.child_object_id}`,
        group_id: groupId,
        user_id: `wp-${r.child_object_id}`,
        name,
        role: decoded.memberTypes.includes("owner") ? "owner" : decoded.memberTypes.includes("admin") ? "admin" : "nothing special",
        invitation_status: "pending",
        invited_email: null,
        created_at: null,
      };
    });
  } catch (e) {
    throw e instanceof Error ? e : new Error(String(e));
  }
}

export async function cancelInvitationWordPress(invitationId: string): Promise<void> {
  const [groupPart, userPart] = invitationId.split(":");
  const groupId = normalizeWpObjectId(groupPart);
  const userId = normalizeWpObjectId(userPart);
  if (!groupId || !userId) return;
  await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
    method: "POST",
    body: { parent_id: groupId, child_id: userId, context: "child", store_items_type: "disconnect" },
  });
}

export async function fetchMyPendingInvitationsWordPress(): Promise<any[]> {
  try {
    const wpUser = getStoredWPUser();
    if (!wpUser?.user_id) return [];
    const userId = Number(wpUser.user_id);
    const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/parents/${userId}`);
    const pending = (Array.isArray(rels) ? rels : []).filter(
      (r: any) => decodeRel72Meta(r?.meta).invitationStatus === "pending"
    );
    // Enrich with real group names
    const enriched = await Promise.all(pending.map(async (r: any) => {
      const groupId = r.parent_object_id ? String(r.parent_object_id) : null;
      let groupName = "Care Group";
      if (groupId) {
        try {
          const g = await wordpressCCTFetch<any>(T.careGroup.slug, { id: groupId });
          groupName = g?.name || groupName;
        } catch {}
      }
      return {
        id: `${r.parent_object_id}:${userId}`,
        group_id: groupId,
        user_id: `wp-${userId}`,
        role: "member",
        invitation_status: "pending",
        created_at: null,
        group: groupId ? { id: groupId, name: groupName } : null,
      };
    }));
    return enriched;
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function acceptInvitationWordPress(invitationId: string, displayName?: string | undefined): Promise<void> {
  const [groupPart, userPart] = invitationId.split(":");
  const groupId = normalizeWpObjectId(groupPart);
  const userId = normalizeWpObjectId(userPart) || (getStoredWPUser()?.user_id ? Number(getStoredWPUser()!.user_id) : 0);
  if (!groupId || !userId) return;
  const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/children/${groupId}`);
  const row = (Array.isArray(rels) ? rels : []).find((r: any) => Number(r.child_object_id) === userId);
  const decoded = row ? decodeRel72Meta(row.meta) : null;
  if (!decoded) throw new Error("This invitation is no longer available.");
  if (decoded.invitationStatus === "accepted") return;
  if (decoded.invitationStatus !== "pending") throw new Error("This invitation is no longer available.");
  // Keep the role the invitation offered (a56); only the status flips.
  await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
    method: "POST",
    body: {
      parent_id: groupId,
      child_id: userId,
      context: "child",
      store_items_type: "update",
      meta: memberMeta({
        displayName: displayName?.trim() || decoded.displayName || (await fetchMyAppUserName()),
        memberTypes: decoded.memberTypes,
        memberRoles: decoded.memberRoles,
        invitationStatus: "accepted",
      }),
    },
  });
  await notifyInviteOutcome(groupId, true);
}

export async function declineInvitationWordPress(invitationId: string): Promise<void> {
  const [groupPart, userPart] = invitationId.split(":");
  const groupId = normalizeWpObjectId(groupPart);
  const userId = normalizeWpObjectId(userPart) || (getStoredWPUser()?.user_id ? Number(getStoredWPUser()!.user_id) : 0);
  if (!groupId || !userId) return;
  await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
    method: "POST",
    body: { parent_id: groupId, child_id: userId, context: "child", store_items_type: "update", meta: memberMeta({ invitationStatus: "declined" }) },
  });
  await notifyInviteOutcome(groupId, false);
}

/** Tell the group's owners/admins how an invitation was answered. Never throws. */
async function notifyInviteOutcome(groupId: number, accepted: boolean): Promise<void> {
  try {
    const [{ notifyInviteResponse }, admins, name] = await Promise.all([
      import("@/features/notifications/notify-events"),
      groupAdminIds(groupId),
      groupNameOf(groupId),
    ]);
    await notifyInviteResponse(admins, String(groupId), name, accepted);
  } catch { /* best-effort */ }
}


// ─── Member Roles & Removal ─────────────────────────────────
// JetEngine relation 72 (care_group → users) dictionary meta fields.
export async function updateMemberRoleWordPress(memberId: string, updates: any, groupId?: string | undefined): Promise<void> {
  const normalizedGroupId = normalizeWpObjectId(groupId);
  const normalizedMemberId = normalizeWpObjectId(memberId);
  if (!normalizedGroupId || !normalizedMemberId) return;
  const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/children/${normalizedGroupId}`);
  const existing = (Array.isArray(rels) ? rels : []).find((r: any) => Number(r.child_object_id) === normalizedMemberId);
  const decoded = decodeRel72Meta(existing?.meta);
  const nextTypes = new Set(decoded.memberTypes.length ? decoded.memberTypes : ["nothing special"]);
  const nextRoles = new Set(decoded.memberRoles.length ? decoded.memberRoles : ["nothing special"]);

  if (typeof updates === "string") {
    nextTypes.clear();
    nextTypes.add(updates);
  } else {
    if (updates?.is_owner !== undefined) updates.is_owner ? nextTypes.add("owner") : nextTypes.delete("owner");
    if (updates?.is_admin !== undefined) updates.is_admin ? nextTypes.add("admin") : nextTypes.delete("admin");
    if (updates?.is_cared_one !== undefined) updates.is_cared_one ? nextRoles.add("cared one") : nextRoles.delete("cared one");
  }
  if ([...nextTypes].some((v) => v !== "nothing special")) nextTypes.delete("nothing special");
  if ([...nextRoles].some((v) => v !== "nothing special")) nextRoles.delete("nothing special");
  await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
    method: "POST",
    body: {
      parent_id: normalizedGroupId,
      child_id: normalizedMemberId,
      context: "child",
      store_items_type: "update",
      meta: memberMeta({
        displayName: decoded.displayName || undefined,
        memberTypes: [...nextTypes],
        memberRoles: [...nextRoles],
        invitationStatus: decoded.invitationStatus,
      }),
    },
  });
  // The affected member must know their own role changed — non-blocking.
  try {
    const { notifyMemberRoleChanged } = await import("@/features/notifications/notify-events");
    const label = [...nextTypes].filter((v) => v !== "nothing special").join(", ") || "member";
    await notifyMemberRoleChanged(normalizedMemberId, String(normalizedGroupId), label);
  } catch { /* best-effort */ }
}

export async function removeGroupMemberWordPress(memberId: string, groupId?: string | undefined): Promise<void> {
  const normalizedGroupId = normalizeWpObjectId(groupId);
  const normalizedMemberId = normalizeWpObjectId(memberId);
  if (normalizedGroupId && normalizedMemberId) {
    const name = await groupNameOf(normalizedGroupId);
    await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
      method: "POST",
      body: { parent_id: normalizedGroupId, child_id: normalizedMemberId, context: "child", store_items_type: "disconnect" },
    });
    try {
      const { notifyMemberRemoved } = await import("@/features/notifications/notify-events");
      await notifyMemberRemoved(normalizedMemberId, name);
    } catch { /* best-effort */ }
  }
}


// ─── Group invite links (CCT 200 + Rel 222) ─────────────────
// a55 token · a56 name · a57 expires_at · a58 max_uses · a59 use_count
// a60 is revoked (Radio) · a61 note · a62 invited as (Radio) · a63 custom / app native (Radio)
function generateInviteToken(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 10; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export type InvitedAs = "normal group member" | "owner" | "admin";
export type InviteSource = "custom" | "app native generated";

const INVITED_AS_CODE: Record<InvitedAs, string> = {
  "normal group member": O_INVITE.THE_USER_IS_INVITED_AS.NORMAL_GROUP_MEMBER,
  owner: O_INVITE.THE_USER_IS_INVITED_AS.OWNER,
  admin: O_INVITE.THE_USER_IS_INVITED_AS.ADMIN,
};
const INVITED_AS_LABEL: Record<string, InvitedAs> = {
  [O_INVITE.THE_USER_IS_INVITED_AS.NORMAL_GROUP_MEMBER]: "normal group member",
  [O_INVITE.THE_USER_IS_INVITED_AS.OWNER]: "owner",
  [O_INVITE.THE_USER_IS_INVITED_AS.ADMIN]: "admin",
};
const SOURCE_CODE: Record<InviteSource, string> = {
  custom: O_INVITE.CUSTOM_OR_APP_NATIVE_GENERATED.CUSTOM,
  "app native generated": O_INVITE.CUSTOM_OR_APP_NATIVE_GENERATED.APP_NATIVE_GENERATED,
};
const SOURCE_LABEL: Record<string, InviteSource> = {
  [O_INVITE.CUSTOM_OR_APP_NATIVE_GENERATED.CUSTOM]: "custom",
  [O_INVITE.CUSTOM_OR_APP_NATIVE_GENERATED.APP_NATIVE_GENERATED]: "app native generated",
};

export function normalizeInvite(raw: any, groupId?: string | undefined) {
  const id = String(raw.id || raw._ID || "");
  const hasExpiration = String(raw[F_INVITE.HAS_EXPIRATION] || "") === O_INVITE.HAS_EXPIRATION.YES;
  const expires = hasExpiration && raw[F_INVITE.EXPIRES_AT] ? String(raw[F_INVITE.EXPIRES_AT]) : null;
  const isExpired = expires ? new Date(expires).getTime() < Date.now() : false;
  const hasMaxUses = String(raw[F_INVITE.HAS_MAX_USES] || "") === O_INVITE.HAS_MAX_USES.YES;
  const maxUses = hasMaxUses ? Number(raw[F_INVITE.MAX_USES] || 0) : 0;
  const useCount = Number(raw[F_INVITE.USE_COUNT] || 0);
  // a60 Is active: empty counts as Yes (default).
  const isRevoked = String(raw[F_INVITE.IS_ACTIVE] || "") === O_INVITE.IS_ACTIVE.NO;
  const isExhausted = hasMaxUses && useCount >= maxUses;
  return {
    id,
    group_id: groupId || null,
    token: raw[F_INVITE.TOKEN] || "",
    name: raw[F_INVITE.NAME] || "",
    note: raw[F_INVITE.NOTE] || "",
    kind: (String(raw[F_INVITE.INVITE_LINK_OR_JOIN_CODE] || "") === O_INVITE.INVITE_LINK_OR_JOIN_CODE.PASS_CODE ? "code" : "link") as InviteKind,
    join_code: raw[F_INVITE.JOIN_CODE] || "",
    invited_as: INVITED_AS_LABEL[String(raw[F_INVITE.THE_USER_IS_INVITED_AS] || "")] || "normal group member",
    source: SOURCE_LABEL[String(raw[F_INVITE.CUSTOM_OR_APP_NATIVE_GENERATED] || "")] || "custom",
    has_expiration: hasExpiration,
    expires_at: expires,
    has_max_uses: hasMaxUses,
    max_uses: maxUses,
    use_count: useCount,
    is_revoked: isRevoked,
    is_expired: isExpired,
    is_exhausted: isExhausted,
    is_active: !isRevoked && !isExpired && !isExhausted,
    created_at: raw.created_at || raw.cct_created || null,
  };
}

export type InviteKind = "link" | "code";

/**
 * Only the links the group's owners/admins created themselves are listed
 * (a63 = Custom). App-native one-time links stay out of the list.
 */
export async function fetchGroupInvitesWordPress(groupId: string): Promise<any[]> {
  try {
    const items = await fetchRelatedCctItems(REL_GROUP_INVITE, groupId, T.careGroupInvite.slug);
    return items.map((i: any) => normalizeInvite(i, groupId)).filter((i) => i.source === "custom");
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function createGroupInviteWordPress(input: {
  groupId: string;
  name?: string | undefined;
  note?: string | undefined;
  expiresAt?: string | null | undefined;
  maxUses?: number | undefined;
  token?: string | undefined;
  invitedAs?: InvitedAs | undefined;
  source?: InviteSource | undefined;
  kind?: InviteKind | undefined;
  joinCode?: string | undefined;
}): Promise<any> {
  const token = (input.token || generateInviteToken()).trim();
  const source: InviteSource = input.source || "custom";
  const native = source === "app native generated";
  const expires = native ? "" : (input.expiresAt || "");
  const maxUses = native ? 0 : Number(input.maxUses || 0);
  const kind: InviteKind = input.kind || "link";
  const row = {
    [F_INVITE.TOKEN]: token,
    [F_INVITE.NAME]: input.name || "",
    [F_INVITE.HAS_EXPIRATION]: expires ? O_INVITE.HAS_EXPIRATION.YES : O_INVITE.HAS_EXPIRATION.NO,
    [F_INVITE.EXPIRES_AT]: expires,
    [F_INVITE.HAS_MAX_USES]: maxUses > 0 ? O_INVITE.HAS_MAX_USES.YES : O_INVITE.HAS_MAX_USES.NO,
    // JetEngine REST validates CCT number columns as strings — send them as strings.
    [F_INVITE.MAX_USES]: String(maxUses),
    [F_INVITE.USE_COUNT]: "0",
    [F_INVITE.IS_ACTIVE]: O_INVITE.IS_ACTIVE.YES,
    [F_INVITE.NOTE]: input.note || "",
    [F_INVITE.THE_USER_IS_INVITED_AS]: INVITED_AS_CODE[input.invitedAs || "normal group member"],
    [F_INVITE.CUSTOM_OR_APP_NATIVE_GENERATED]: SOURCE_CODE[source],
    [F_INVITE.INVITE_LINK_OR_JOIN_CODE]: kind === "code" ? O_INVITE.INVITE_LINK_OR_JOIN_CODE.PASS_CODE : O_INVITE.INVITE_LINK_OR_JOIN_CODE.INVITE_LINK,
    [F_INVITE.JOIN_CODE]: kind === "code" ? String(input.joinCode || "").trim() : "",
  };
  const created = await wordpressCCTFetch<any>(T.careGroupInvite.slug, { method: "POST", body: row });
  const groupIdNum = normalizeWpObjectId(input.groupId);
  const inviteId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  if (groupIdNum && inviteId) {
    await wordpressFetch(`jet-rel/${REL_GROUP_INVITE}`, {
      method: "POST",
      body: { parent_id: groupIdNum, child_id: inviteId, context: "child", store_items_type: "update" },
    });
  }
  // The CCT POST reply only echoes the new row id, so the row is rebuilt from what was written.
  return normalizeInvite({ ...created, ...row, id: inviteId }, input.groupId);
}

export async function updateGroupInviteWordPress(id: string, updates: {
  name?: string | undefined;
  note?: string | undefined;
  token?: string | undefined;
  expiresAt?: string | null | undefined;
  maxUses?: number | undefined;
  isRevoked?: boolean | undefined;
  invitedAs?: InvitedAs | undefined;
  joinCode?: string | undefined;
}): Promise<void> {
  const body: Record<string, any> = {};
  if (updates.name !== undefined) body[F_INVITE.NAME] = updates.name;
  if (updates.note !== undefined) body[F_INVITE.NOTE] = updates.note;
  if (updates.token !== undefined) body[F_INVITE.TOKEN] = updates.token;
  if (updates.joinCode !== undefined) body[F_INVITE.JOIN_CODE] = updates.joinCode.trim();
  if (updates.expiresAt !== undefined) {
    body[F_INVITE.HAS_EXPIRATION] = updates.expiresAt ? O_INVITE.HAS_EXPIRATION.YES : O_INVITE.HAS_EXPIRATION.NO;
    body[F_INVITE.EXPIRES_AT] = updates.expiresAt || "";
  }
  if (updates.maxUses !== undefined) {
    const n = Number(updates.maxUses || 0);
    body[F_INVITE.HAS_MAX_USES] = n > 0 ? O_INVITE.HAS_MAX_USES.YES : O_INVITE.HAS_MAX_USES.NO;
    body[F_INVITE.MAX_USES] = String(n);
  }
  if (updates.isRevoked !== undefined) {
    body[F_INVITE.IS_ACTIVE] = updates.isRevoked ? O_INVITE.IS_ACTIVE.NO : O_INVITE.IS_ACTIVE.YES;
  }
  if (updates.invitedAs !== undefined) body[F_INVITE.THE_USER_IS_INVITED_AS] = INVITED_AS_CODE[updates.invitedAs];
  await wordpressCCTFetch(T.careGroupInvite.slug, { id, method: "PUT", body });
}

export async function deleteGroupInviteWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(T.careGroupInvite.slug, { id, method: "DELETE" });
}

/** Invite-link preview for the join page: which group, invited as what. */
export async function previewGroupInviteWordPress(token: string): Promise<{
  group_id: string;
  group_name: string;
  invited_as: InvitedAs;
  note: string;
  name: string;
}> {
  // Older invite links only; the group's own link is /group/<id>.
  const { invite, groupId, groupName } = await resolveInviteByToken(token);
  return {
    group_id: String(groupId),
    group_name: groupName,
    invited_as: invite.invited_as as InvitedAs,
    note: invite.note,
    name: invite.name,
  };
}


// ─── Join by invite link / invite code ──────────────────────
/** Finds a CCT 200 link by its token (a55), validates it, resolves its group. */
async function resolveInviteByToken(token: string): Promise<{
  invite: ReturnType<typeof normalizeInvite>;
  inviteId: number;
  groupId: number;
  groupName: string;
}> {
  const trimmed = (token || "").trim();
  if (!trimmed) throw new Error("Invalid invite link");
  // WordPress finds the token itself (a55 = token); case-insensitive match is re-checked below.
  const invites = await wordpressCCTFetch<any[]>(T.careGroupInvite.slug, { params: { _limit: 20, _filters: JSON.stringify([{ field: F_INVITE.TOKEN, operator: "LIKE", value: trimmed }]) } });
  if (!Array.isArray(invites)) throw new Error("Invalid invite link");
  const lower = trimmed.toLowerCase();
  const match = invites.find((i: any) => String(i[F_INVITE.TOKEN] || "").trim().toLowerCase() === lower);
  if (!match) throw new Error("Invalid invite link");
  const invite = normalizeInvite(match);
  if (invite.is_revoked) throw new Error("This invite link has been revoked.");
  if (invite.is_expired) throw new Error("This invite link has expired.");
  if (invite.is_exhausted) throw new Error("This invite link has reached its maximum uses.");

  const inviteId = normalizeWpObjectId(match.id || match._ID);
  const parents = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_INVITE}/parents/${inviteId}`);
  const groupId = Array.isArray(parents) && parents.length ? Number(parents[0].parent_object_id) : 0;
  if (!groupId) throw new Error("This invite link is not connected to a group.");
  const groupName = await groupNameOf(groupId);
  return { invite, inviteId, groupId, groupName };
}

/**
 * Completes the group onboarding popup: writes the Rel 223 membership with the
 * in-group display name and the role the link invited the person as, then bumps
 * a59 use count.
 */
export async function joinGroupByCodeWordPress(token: string, displayName?: string | undefined): Promise<any> {
  try {
    const { invite, inviteId, groupId, groupName } = await resolveInviteByToken(token);

    const wpUser = getStoredWPUser();
    const userId = wpUser?.user_id ? Number(wpUser.user_id) : 0;
    if (!userId) throw new Error("Please sign in to join this group.");

    const existingMembers = await wordpressFetch<any[]>(
      `jet-rel/${REL_GROUP_MEMBER}/children/${groupId}`
    );
    const alreadyMember = (Array.isArray(existingMembers) ? existingMembers : [])
      .some((r: any) => Number(r.child_object_id) === userId
        && decodeRel72Meta(r?.meta).invitationStatus === "accepted");

    if (alreadyMember) {
      return { group_id: String(groupId), group_name: groupName, already_member: true };
    }

    // a62 decides the membership type written on Rel 223 a56.
    const memberType = invite.invited_as === "owner"
      ? "owner"
      : invite.invited_as === "admin"
        ? "admin"
        : "nothing special";

    await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
      method: "POST",
      body: {
        parent_id: groupId,
        child_id: userId,
        context: "child",
        store_items_type: "update",
        meta: memberMeta({
          displayName: displayName?.trim() || (await fetchMyAppUserName()),
          memberTypes: [memberType],
          memberRoles: ["nothing special"],
          invitationStatus: "accepted",
        }),
      },
    });

    // Every use updates a59 Use count.
    wordpressCCTFetch(T.careGroupInvite.slug, {
      id: String(inviteId),
      method: "PUT",
      body: { [F_INVITE.USE_COUNT]: String(Number(invite.use_count || 0) + 1) },
    }).catch(() => {});

    return { group_id: String(groupId), group_name: groupName, already_member: false };
  } catch (e: any) {
    throw new Error(e?.message || "Invalid invite link");
  }
}

/** All join codes of one group (CCT 200 rows with a64 = Pass code, linked by Rel 222). */
async function groupJoinCodes(gid: number) {
  const items = await fetchRelatedCctItems(REL_GROUP_INVITE, String(gid), T.careGroupInvite.slug);
  return items.map((i: any) => normalizeInvite(i, String(gid))).filter((i) => i.kind === "code" && i.join_code);
}

/**
 * Join code path (CCT 200, a64 = Pass code): a non-member types one of the
 * group's join codes on the group page; the code's own expiry, max uses and
 * a60 decide whether it still works, a62 decides the membership type, and
 * every successful use adds one to a59.
 */
export async function joinGroupByJoinCodeWordPress(groupId: string, code: string, displayName?: string | undefined): Promise<any> {
  const gid = normalizeWpObjectId(groupId);
  if (!gid) throw new Error("Invalid care group");
  const typed = String(code || "").trim().toLowerCase();
  const [group, codes] = await Promise.all([
    wordpressCCTFetch<any>(T.careGroup.slug, { id: String(gid) }),
    groupJoinCodes(gid),
  ]);
  if (String(group?.[F_GROUP.STATUS] ?? "") === O_GROUP.STATUS.NO) throw new Error("This care group is no longer active.");
  const matches = codes.filter((c) => String(c.join_code).trim().toLowerCase() === typed);
  if (!matches.length) throw new Error("That join code is not correct.");
  const usable = matches.find((c) => c.is_active);
  if (!usable) {
    const m = matches[0]!;
    throw new Error(m.is_revoked ? "This join code has been turned off." : m.is_expired ? "This join code has expired." : "This join code has reached its maximum uses.");
  }
  const wpUser = getStoredWPUser();
  const userId = wpUser?.user_id ? Number(wpUser.user_id) : 0;
  if (!userId) throw new Error("Please sign in to join this group.");
  const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/children/${gid}`);
  const existing = (Array.isArray(rels) ? rels : []).find((r: any) => Number(r.child_object_id) === userId);
  const decoded = existing ? decodeRel72Meta(existing.meta) : null;
  if (decoded?.invitationStatus === "accepted") {
    return { group_id: String(gid), group_name: group?.[F_GROUP.NAME] || "", already_member: true };
  }
  const memberType = usable.invited_as === "owner" ? "owner" : usable.invited_as === "admin" ? "admin" : "nothing special";
  await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
    method: "POST",
    body: {
      parent_id: gid,
      child_id: userId,
      context: "child",
      store_items_type: "update",
      meta: memberMeta({
        displayName: displayName?.trim() || (await fetchMyAppUserName()),
        memberTypes: [memberType],
        memberRoles: ["nothing special"],
        invitationStatus: "accepted",
      }),
    },
  });
  await wordpressCCTFetch(T.careGroupInvite.slug, {
    id: String(usable.id),
    method: "PUT",
    body: { [F_INVITE.USE_COUNT]: String(usable.use_count + 1) },
  });
  return { group_id: String(gid), group_name: group?.[F_GROUP.NAME] || "", already_member: false };
}

/**
 * Legacy code box: older invite-link codes (CCT 200 a55) that were already
 * sent out keep working. Join codes are only typed on the group's own page,
 * because six digits are not unique across groups.
 */
export async function joinGroupByAnyCodeWordPress(code: string, displayName?: string | undefined): Promise<any> {
  const trimmed = String(code || "").trim();
  if (!trimmed) throw new Error("Please enter the code you were given.");
  return joinGroupByCodeWordPress(trimmed, displayName);
}

// ─── One group link: /group/<id> ────────────────────────────

export type GroupLinkStatus = "none" | "pending" | "accepted" | "declined";

/** What the group page needs to know about this group and the signed-in viewer. */
export async function fetchGroupLinkStateWordPress(groupId: string): Promise<{
  group_id: string;
  group_name: string;
  found: boolean;
  is_active: boolean;
  has_join_code: boolean;
  my_status: GroupLinkStatus;
  my_invited_as: InvitedAs;
  i_am_admin: boolean;
}> {
  const gid = normalizeWpObjectId(groupId);
  const empty = { group_id: String(groupId), group_name: "", found: false, is_active: false, has_join_code: false, my_status: "none" as GroupLinkStatus, my_invited_as: "normal group member" as InvitedAs, i_am_admin: false };
  if (!gid) return empty;
  const [group, codes] = await Promise.all([
    wordpressCCTFetch<any>(T.careGroup.slug, { id: String(gid) }).catch(() => null),
    groupJoinCodes(gid).catch(() => []),
  ]);
  if (!group || !(group?._ID || group?.item_id || group?.id || group?.[F_GROUP.NAME])) return empty;
  const userId = Number(getStoredWPUser()?.user_id || 0);
  let myStatus: GroupLinkStatus = "none";
  let invitedAs: InvitedAs = "normal group member";
  let iAmAdmin = false;
  if (userId) {
    const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/children/${gid}`);
    const mine = (Array.isArray(rels) ? rels : []).find((r: any) => Number(r.child_object_id) === userId);
    if (mine) {
      const d = decodeRel72Meta(mine.meta);
      myStatus = d.invitationStatus;
      invitedAs = d.memberTypes.includes("owner") ? "owner" : d.memberTypes.includes("admin") ? "admin" : "normal group member";
      iAmAdmin = myStatus === "accepted" && (d.memberTypes.includes("owner") || d.memberTypes.includes("admin"));
    }
  }
  return {
    group_id: String(gid),
    group_name: group?.[F_GROUP.NAME] || "",
    found: true,
    is_active: String(group?.[F_GROUP.STATUS] ?? "") !== O_GROUP.STATUS.NO,
    has_join_code: codes.some((c) => c.is_active),
    my_status: myStatus,
    my_invited_as: invitedAs,
    i_am_admin: iAmAdmin,
  };
}

/**
 * "Ask to join": no membership row is written. The group's owners and admins
 * get an inbox notice that opens this group's page with the request on it.
 */
export async function requestToJoinGroupWordPress(groupId: string): Promise<void> {
  const gid = normalizeWpObjectId(groupId);
  const userId = Number(getStoredWPUser()?.user_id || 0);
  if (!gid) throw new Error("Invalid care group");
  if (!userId) throw new Error("Please sign in first.");
  const [admins, name] = await Promise.all([groupAdminIds(gid), groupNameOf(gid)]);
  if (admins.length === 0) throw new Error("This group has no admin who can let you in.");
  const { notifyJoinRequest } = await import("@/features/notifications/notify-events");
  const { careGroupPath } = await import("@/features/care-groups/join-link");
  await notifyJoinRequest(admins, name, `${careGroupPath(gid)}?request=${userId}`);
}

/** The person behind a join request, read fresh for the admin's decision. */
export async function fetchJoinRequesterWordPress(groupId: string, requesterId: string): Promise<{ user_id: string; name: string; status: GroupLinkStatus }> {
  const gid = normalizeWpObjectId(groupId);
  const uid = normalizeWpObjectId(requesterId);
  if (!gid || !uid) throw new Error("Invalid request");
  const [profile, rels] = await Promise.all([
    fetchWPUserPublicProfile(uid).catch(() => null),
    wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/children/${gid}`),
  ]);
  const row = (Array.isArray(rels) ? rels : []).find((r: any) => Number(r.child_object_id) === uid);
  return {
    user_id: String(uid),
    name: profile?.full_name || "",
    status: row ? decodeRel72Meta(row.meta).invitationStatus : "none",
  };
}

/** Admin answers a join request: approving writes the accepted Rel 223 row. */
export async function answerJoinRequestWordPress(groupId: string, requesterId: string, approve: boolean): Promise<void> {
  const gid = normalizeWpObjectId(groupId);
  const uid = normalizeWpObjectId(requesterId);
  if (!gid || !uid) throw new Error("Invalid request");
  const name = await groupNameOf(gid);
  const { careGroupPath } = await import("@/features/care-groups/join-link");
  if (approve) {
    const profile = await fetchWPUserPublicProfile(uid).catch(() => null);
    await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
      method: "POST",
      body: {
        parent_id: gid,
        child_id: uid,
        context: "child",
        store_items_type: "update",
        meta: memberMeta({
          displayName: profile?.full_name || "",
          memberTypes: ["nothing special"],
          memberRoles: ["nothing special"],
          invitationStatus: "accepted",
        }),
      },
    });
  }
  try {
    const { notifyJoinRequestAnswered } = await import("@/features/notifications/notify-events");
    await notifyJoinRequestAnswered(uid, name, approve, careGroupPath(gid));
  } catch { /* best-effort */ }
}


// ─── Gallery ────────────────────────────────────────────────
// CCT slug: care_group_gallery | fields: image (Media ID), image_description (textarea), taken_at (datetime)
// Linked to care_group via JetEngine Relation 46 (1:M)
async function resolveMediaUrl(mediaId: number | string | null): Promise<string | null> {
  if (!mediaId) return null;
  try {
    const m: any = await wordpressFetch(`/wp-json/wp/v2/media/${mediaId}`);
    return (
      m?.media_details?.sizes?.medium_large?.source_url ||
      m?.media_details?.sizes?.medium?.source_url ||
      m?.source_url ||
      null
    );
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function fetchCareGroupGalleryWordPress(groupId: string): Promise<any[]> {
  try {
    const items = await fetchRelatedCctItems(REL_GROUP_GALLERY, groupId, "care_group_gallery");
    const enriched = await Promise.all(
      items.map(async (m: any) => {
        const mediaId = m[F_GALLERY.IMAGE] ?? null;
        const image_url = await resolveMediaUrl(mediaId);
        return {
          id: String(m.id || m._ID),
          group_id: groupId,
          media_id: mediaId,
          image_url,
          url: image_url,
          type: "image",
          caption: m[F_GALLERY.IMAGE_DESCRIPTION] || "",
          taken_at: m[F_GALLERY.TAKEN_AT] || null,
          created_at: m.created_at,
        };
      })
    );
    return enriched;
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

/**
 * Upload a File to WP Media Library and return the media ID.
 * Delegates to the shared uploader, which falls back to the privileged
 * wp-admin-ops path when WordPress refuses direct uploads for the role
 * (subscribers get 403 rest_cannot_create on wp/v2/media).
 */
export async function uploadToWPMedia(file: File): Promise<number> {
  const { uploadWPMedia } = await import("@/lib/wp-media");
  const media = await uploadWPMedia(file);
  if (!media?.id) throw new Error("Media upload failed");
  return Number(media.id);
}


export async function createCareGroupGalleryItemWordPress(
  groupId: string,
  mediaId: number,
  caption?: string | undefined,
  takenAt?: string | undefined,
): Promise<void> {
  const normalizedGroupId = normalizeWpObjectId(groupId);
  const created = await wordpressCCTFetch<any>(T.careGroupGallery.slug, {
    method: "POST",
    body: {
      // JetEngine REST rejects numeric payloads (rest_invalid_type) — always send strings
      [F_GALLERY.IMAGE]: String(mediaId),

      [F_GALLERY.IMAGE_DESCRIPTION]: caption || "",
      [F_GALLERY.TAKEN_AT]: takenAt || new Date().toISOString().slice(0, 19).replace("T", " "),
    },
  });
  const itemId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  if (normalizedGroupId && itemId) {
    await wordpressFetch(`jet-rel/${REL_GROUP_GALLERY}`, {
      method: "POST",
      body: { parent_id: normalizedGroupId, child_id: itemId, context: "child", store_items_type: "update" },
    });
  }
}

export async function deleteCareGroupGalleryItemWordPress(itemId: string): Promise<void> {
  await wordpressCCTFetch(T.careGroupGallery.slug, { id: itemId, method: "DELETE" });
}

// ─── Sub-groups (CCT 74 — care_group_private_member_group) ──
export async function fetchMemberCategoriesWordPress(groupId: string): Promise<any[]> {
  try {
    const cats = await fetchRelatedCctItems(REL_GROUP_SUBGROUP, groupId, "care_group_pmg");
    return cats.map((c: any) => ({
      id: String(c.id || c._ID),
      group_id: groupId,
      name: c[F_SUBGROUP.NAME] || "",
      description: c[F_SUBGROUP.DESCRIPTION] || null,
      color: c[F_SUBGROUP.COLOR] || null,
      created_at: c.created_at,
    }));
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function createMemberCategoryWordPress(groupId: string, name: string, color?: string | undefined, description?: string | undefined): Promise<void> {
  const created = await wordpressCCTFetch<any>(T.careGroupPrivateMemberGroup.slug, {
    method: "POST",
    body: {
      [F_SUBGROUP.NAME]: name,
      [F_SUBGROUP.DESCRIPTION]: description || "",
      [F_SUBGROUP.COLOR]: color || "",
    },
  });
  const normalizedGroupId = normalizeWpObjectId(groupId);
  const categoryId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  if (normalizedGroupId && categoryId) {
    await wordpressFetch(`jet-rel/${REL_GROUP_SUBGROUP}`, {
      method: "POST",
      body: { parent_id: normalizedGroupId, child_id: categoryId, context: "child", store_items_type: "update" },
    });
    const wpUser = getStoredWPUser();
    const ownerId = wpUser?.user_id ? Number(wpUser.user_id) : 0;
    if (ownerId) {
      try { await addSubgroupOwnerWordPress(String(categoryId), ownerId); } catch {}
    }
  }
}

export async function updateMemberCategoryWordPress(
  categoryId: string,
  updates: { name?: string | undefined; description?: string | undefined; color?: string | undefined }
): Promise<void> {
  const body: Record<string, string> = {};
  if (updates.name !== undefined) body[F_SUBGROUP.NAME] = updates.name;
  if (updates.description !== undefined) body[F_SUBGROUP.DESCRIPTION] = updates.description;
  if (updates.color !== undefined) body[F_SUBGROUP.COLOR] = updates.color;
  await wordpressCCTFetch(T.careGroupPrivateMemberGroup.slug, {
    id: categoryId,
    method: "POST",
    body,
  });
}

export async function deleteMemberCategoryWordPress(categoryId: string): Promise<void> {
  await wordpressCCTFetch(T.careGroupPrivateMemberGroup.slug, { id: categoryId, method: "DELETE" });
}

// ─── Sub-group membership (REL 225) ─────────────────────────
// a55 member types (Radio) { nothing special | owner | admin }
// a56 invitation status — DEPRECATED by the dictionary: sub-group members are
// added directly by the sub-group's owners/admins, so there is no invitation,
// no request and no approval step.
const subgroupMeta = encodeRel75Meta;

export interface SubgroupMemberRecord {
  user_id: number;
  types: string[];
  is_owner: boolean;
  is_admin: boolean;
}

async function fetchSubgroupMemberRecords(subgroupId: string): Promise<SubgroupMemberRecord[]> {
  const sid = normalizeWpObjectId(subgroupId);
  if (!sid) return [];
  try {
    const rels = await wordpressFetch<any[]>(`jet-rel/${REL_SUBGROUP_MEMBERS}/children/${sid}`);
    return (Array.isArray(rels) ? rels : [])
      .map((r: any): SubgroupMemberRecord | null => {
        const uid = Number(r.child_object_id);
        if (!uid) return null;
        const { types } = decodeRel75Meta(r?.meta);
        const is_owner = types.includes("owner");
        const is_admin = types.includes("admin") || is_owner;
        return { user_id: uid, types: types.length ? types : ["nothing special"], is_owner, is_admin };
      })
      .filter(Boolean) as SubgroupMemberRecord[];
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

/** Member user ids of a sub-group. */
export async function fetchSubgroupMembersWordPress(subgroupId: string): Promise<number[]> {
  const recs = await fetchSubgroupMemberRecords(subgroupId);
  return recs.map((r) => r.user_id);
}

/** Full member records (with owner/admin flags) for management views. */
export async function fetchSubgroupMemberRecordsWordPress(subgroupId: string): Promise<SubgroupMemberRecord[]> {
  return fetchSubgroupMemberRecords(subgroupId);
}

/** Sub-group owners/admins add members directly. */
export async function addMemberToSubgroupWordPress(
  subgroupId: string,
  userId: string | number,
  opts: { types?: string[] | undefined } = {},
): Promise<void> {
  const sid = normalizeWpObjectId(subgroupId);
  const uid = normalizeWpObjectId(userId);
  if (!sid || !uid) return;
  await wordpressFetch(`jet-rel/${REL_SUBGROUP_MEMBERS}`, {
    method: "POST",
    body: {
      parent_id: sid,
      child_id: uid,
      context: "child",
      store_items_type: "update",
      meta: subgroupMeta({ types: opts.types }),
    },
  });
}

export async function removeMemberFromSubgroupWordPress(subgroupId: string, userId: string | number): Promise<void> {
  const sid = normalizeWpObjectId(subgroupId);
  const uid = normalizeWpObjectId(userId);
  if (!sid || !uid) return;
  await wordpressFetch(`jet-rel/${REL_SUBGROUP_MEMBERS}`, {
    method: "POST",
    body: { parent_id: sid, child_id: uid, context: "child", store_items_type: "disconnect" },
  });
}

/** Update sub-group member type (owner / admin / nothing special). */
export async function updateSubgroupMemberRoleWordPress(
  subgroupId: string,
  userId: string | number,
  role: "owner" | "admin" | "nothing special",
): Promise<void> {
  const sid = normalizeWpObjectId(subgroupId);
  const uid = normalizeWpObjectId(userId);
  if (!sid || !uid) return;
  await wordpressFetch(`jet-rel/${REL_SUBGROUP_MEMBERS}`, {
    method: "POST",
    body: {
      parent_id: sid,
      child_id: uid,
      context: "child",
      store_items_type: "update",
      meta: subgroupMeta({ types: [role] }),
    },
  });
}

/** The creator of a sub-group is its owner. */
export async function addSubgroupOwnerWordPress(subgroupId: string, userId: string | number): Promise<void> {
  return addMemberToSubgroupWordPress(subgroupId, userId, { types: ["owner"] });
}

// ─── Search Profiles ────────────────────────────────────────
export async function searchProfilesWordPress(query: string): Promise<any[]> {
  try {
    const users = await wordpressFetch<any[]>("wp/v2/users", {
      params: { search: query, per_page: 20 },
    });
    if (!Array.isArray(users)) return [];
    // WordPress user search only finds accounts; the displayed name comes
    // exclusively from this app's own column on CCT 151 (relation 152).
    // Reuse these already-fetched account rows while batch-reading linked app profiles.
    const userIds = users
      .map((user) => Number(user.id))
      .filter((id) => Number.isFinite(id) && id > 0);
    const { profiles, relationErrors } =
      await fetchAppProfileRowsForUsers(userIds);
    return users.map((user) => {
      const userId = Number(user.id);
      const profile = profiles.get(userId);
      const appName = profile?.[APP_PROFILE_F.NAME];
      const fullName = typeof appName === "string" ? appName.trim() : "";
      const name =
        !Number.isFinite(userId) || userId <= 0 || relationErrors.has(userId)
          ? ""
          : fullName || (user.name || "").trim() || user.slug || "";
      return {
        id: `wp-${user.id}`,
        user_id: `wp-${user.id}`,
        full_name: name,
        email: user.email || null,
        avatar_url: appAvatarUrl(profile),
      };
    });
  } catch (e) {
    throw e instanceof Error ? e : new Error(String(e));
  }
}

// ─── Add Cared One to Group ─────────────────────────────────
// Cared ones are stored as users. Adding them to the group is identical to adding any user via rel 72.
export async function addCaredOneToGroupWordPress(groupId: string, caredOneId: string): Promise<void> {
  const normalizedGroupId = normalizeWpObjectId(groupId);
  const normalizedCaredOneId = normalizeWpObjectId(caredOneId);
  if (!normalizedGroupId || !normalizedCaredOneId) return;
  let displayName = "Cared One";
  try {
    const user = await fetchWPUserSafe(normalizedCaredOneId);
    displayName = user?.name || user?.slug || displayName;
  } catch {}
  await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
    method: "POST",
    body: {
      parent_id: normalizedGroupId,
      child_id: normalizedCaredOneId,
      context: "child",
      store_items_type: "update",
      meta: memberMeta({ displayName, memberTypes: ["nothing special"], memberRoles: ["cared one"], invitationStatus: "accepted" }),
    },
  });
}

// ─── Leave Group ────────────────────────────────────────────
export async function leaveGroupWordPress(groupId: string, userId?: string | undefined): Promise<void> {
  if (!userId) return;
  try {
    const normalizedGroupId = normalizeWpObjectId(groupId);
    const normalizedUserId = normalizeWpObjectId(userId);
    if (!normalizedGroupId || !normalizedUserId) return;
    await wordpressFetch(`jet-rel/${REL_GROUP_MEMBER}`, {
      method: "POST",
      body: { parent_id: normalizedGroupId, child_id: normalizedUserId, context: "child", store_items_type: "disconnect" },
    });
  } catch {}
}
