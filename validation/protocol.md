# Validation protocol IVL-001

**Intended use**  
Demonstrate how a QA tester would verify receipt, review, approval and audit history for synthetic imaging metadata. Run against a fresh local server using Node.js 24 with the dependency lockfile and Chromium from the pinned Playwright package.

| Requirement and risk | Level | Evidence and expected result |
|---|---|---|
| IMG-01 · A retry or conflicting digest could associate the wrong evidence with a study | High | API and SQL. Submit the same ID and digest concurrently. Expect 201 and 200, one study and one receipt. A changed digest returns 409. |
| IMG-02 · An unauthorized or premature approval could change a study's state | High | API. Reject missing credentials, wrong role, wrong state and missing confirmation. Two simultaneous approvals produce one success and one conflict. |
| IMG-03 · Lost or altered audit history could prevent reconstruction | High | API and SQL. Verify chronological actions, actor, approval meaning and UTC timestamp. Reject ordinary SQL updates and deletes to audit rows. |
| IMG-04 · Audit write failure could leave a partially approved study | High | Fault injection. Force audit insertion to fail. Expect 500, unchanged study state and no approval event. Remove the fault and verify recovery. |
| IMG-05 · A reviewer could miss the confirmation or final audit event | High | Playwright plus manual UAT. Receive, review, try unconfirmed approval, approve and view the three events. |
| IMG-06 · A slow worklist could interrupt routine review | Medium | Local load smoke. Run 30 overlapping reads, verify each response, and require p95 below two seconds. |

## Manual UAT protocol

1. Start a clean server and record its commit, Node version and browser version.
2. Use only the keyboard to receive a synthetic study. Verify focus visibility and the RECEIVED announcement.
3. Try approval before review. Expect an invalid transition for a confirmed attempt. Start review and verify IN_REVIEW.
4. Submit an unconfirmed approval. Expect a visible, understandable message and no extra audit event.
5. Confirm approval and verify the final audit trail has exactly three entries. Record screenshots, actual results and an issue ID for each deviation.

## Example defect and tester coaching

**IVL-17 · Simulated · High severity.** If an approval survives a failed audit insert, capture the synthetic study ID, request ID, API status and before/after SQL counts. QA owns reproduction and severity. Engineering owns the transaction fix. Retest the exact same failure path, verify recovery, and attach IMG-04 evidence before closing. In peer review, ask a junior tester to explain why checking HTTP 500 alone would miss a partial write.

## Release decision and training

- Hold a demo release if a high-risk test fails, if the audit record is incomplete, or if the exact build cannot be associated with its evidence.
- Record UAT as pending until a reviewer executes the manual protocol. Record the owner, decision and any accepted risks in the release record.
- For a team exercise, maintain an assigned-training register with due dates and completion evidence. Calculate current completions divided by assigned training items, and flag results below 90%. No team training rate is claimed here.

## Framework references and limits

- Use the intended-use statement, traceability, controlled protocol and summary as a CSV-style documentation exercise. Use risk to decide where to capture scripted evidence in the spirit of CSA and GAMP 5. FDA's cited CSA guidance addresses software used in medical device production or quality management systems. Its application to a specific clinical system requires a separate scope assessment.
- The audit and approval checks illustrate concepts in 21 CFR Part 11, including audit trails and signature manifestations. They cannot establish applicability, identity assurance, records retention, electronic signature compliance or validation of a regulated system.
- [FDA CSA guidance](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/computer-software-assurance-production-and-quality-management-system-software)
- [21 CFR Part 11](https://www.ecfr.gov/current/title-21/chapter-I/subchapter-A/part-11)
