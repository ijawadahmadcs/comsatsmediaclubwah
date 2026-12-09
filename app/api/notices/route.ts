import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { jsonError, readJsonObject, serverError } from "@/lib/api";
import { requireApiSession } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import connectToDatabase from "@/lib/mongodb";
import { NOTICE_TYPES } from "@/lib/notices";
import { getApprovedTeamMemberIds } from "@/lib/teamleadMembers";
import Application from "@/models/Application";
import TeamMember from "@/models/TeamMember";

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;

  const body = await readJsonObject(request);
  if (!body || typeof body.memberId !== "string" || !mongoose.isValidObjectId(body.memberId)) {
    return jsonError("A valid team member is required.", 400);
  }
  if (typeof body.noticeType !== "string" || !NOTICE_TYPES.includes(body.noticeType as (typeof NOTICE_TYPES)[number])) {
    return jsonError("Choose a valid notice type.", 400);
  }

  try {
    await connectToDatabase();
    const member = await TeamMember.findById(body.memberId)
      .select("name team areaOfInterest department contactNumber applicationId")
      .lean();
    if (!member) return jsonError("The selected team member could not be found.", 404);

    if (member.applicationId) {
      const acceptedApplication = await Application.exists({ _id: member.applicationId, status: "Accepted" });
      if (!acceptedApplication) return jsonError("The selected team member is not active.", 404);
    }

    if (auth.account.role === "teamlead") {
      if (!auth.account.team?.trim()) return jsonError("Team Lead access is required.", 403);
      const approvedMemberIds = await getApprovedTeamMemberIds(auth.account.team);
      if (!approvedMemberIds.includes(member._id.toString())) {
        return jsonError("The selected member is outside your team.", 404);
      }
    }

    if (!member.contactNumber) return jsonError("This member does not have a contact number on file.", 400);

    const noticeType = body.noticeType as (typeof NOTICE_TYPES)[number];
    await recordAudit(auth.account, {
      action: "notice_prepared",
      targetType: "team_member",
      targetId: member._id.toString(),
      details: { noticeType },
    });

    return NextResponse.json({
      member: {
        id: member._id.toString(),
        name: member.name,
        team: member.team || member.areaOfInterest || member.department || "Unassigned",
        contactNumber: member.contactNumber,
      },
      issuer: {
        name: auth.account.name || auth.account.registrationNumber,
        role: auth.account.role === "teamlead" ? "Team Lead" : "Admin",
      },
    });
  } catch (error) {
    return serverError("[NOTICE PREPARATION ERROR]", error, "Unable to prepare this notice.");
  }
}
