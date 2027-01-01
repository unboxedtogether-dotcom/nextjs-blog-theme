# Education and commerce operations

The existing Free Information Guide still uses the original challenge URL and registration workflow. Downloading or opening it through that endpoint adds it to the member’s library. The Complete Guide is a separate, optional £4.99 one-off publication. It starts as a draft until payment configuration is verified. It is not a requirement for participation, and this release does not activate subscriptions.

In the deployment preview, open **Education & Guides → 30-Day Barcode Challenge Complete Guide** to review the customer-facing listing, cover, price and reading terms without signing in. That draft listing is not shown on production, and it cannot accept payment or give access to the original PDF. To read the complete edition for review, sign in as an administrator and go to **Team area → Products & Education → Products → 30-Day Barcode Challenge Complete Guide → Edition history → Preview in Unboxed Reader**.

## Unboxed Food Intelligence – Beyond the Label

This guide is a separate £9.99 one-off publication, readable online only and not included with any membership. It starts as a draft with a 999 pence price saved for both sandbox and live, and no Stripe IDs. Deploy previews list it as “Preview only”; production hides it until it is published.

Never commit its PDF. In **Team area → Products & Education → Products**, select the guide, then:

1. Use **Set up test Stripe price** (preview) or **Set up live Stripe price** (production). This creates or reuses the guide’s own Stripe product and £9.99 price and keeps the guide in draft.
2. Upload the private PDF, up to 4 MB. Its first page becomes the cover, unless a cover image has already been uploaded.
3. Use **Preview in Unboxed Reader** in Edition history, then **Release edition**.
4. Set the status to Published and save. Publication is refused without a released edition and a verified Stripe price.

Each deploy preview has its own database, so an edition uploaded in a preview must be uploaded and released again in production.

## Stripe test mode

For the Complete Guide specifically, after configuring the sandbox key and signing secret, open **Team area → Products & Education → Products** in the Deploy Preview. Select the Complete Guide and use **Publish guide for a test purchase**. It creates or reuses and verifies the guide’s £4.99 GBP sandbox price, then publishes the saved listing in the preview database only. This does not charge anyone, publish to production, or change the live Stripe catalogue. The manual process below is available for attaching a price that was set up separately.

The connected Unboxed Together Ltd account exposed only its live catalogue during this review. A read-only search found no product matching “Barcode Challenge,” and no Stripe products or prices were created or modified. The sandbox catalogue was not available to inspect. The Complete Guide remains a draft; its £4.99 catalogue price is not a configured Stripe Price.

1. Open the existing Unboxed Together Stripe account and switch to its sandbox/test environment. Search Products for **30-Day Barcode Challenge Complete Guide**. Reuse an existing matching one-off GBP Price if it is active and exactly **£4.99**; otherwise add a one-time GBP price to the existing product, or create the product only if it does not already exist. Do not use a recurring price. Amounts are entered as minor units in the team area (`499`, `gbp`). Separate sandbox and live Price IDs are required.
2. Use Netlify’s secure configuration for `STRIPE_SECRET_KEY` (sandbox secret key) and `STRIPE_WEBHOOK_SECRET` (endpoint signing secret) in the **Deploy Preview** context. Do not copy these values into a conversation, source file, or client bundle. No publishable key is needed for hosted Checkout.
3. In the sandbox Stripe Dashboard, open **Workbench → Webhooks**, add an endpoint for events on your account, and use the full HTTPS URL of the deployed test preview ending in `/api/education-payments/webhook`. Reveal the signing secret for that particular endpoint to enter it in Netlify's secure form. A CLI listener secret is not the same as a Dashboard endpoint’s secret. The receiver verifies the exact raw request before parsing it.
4. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`, and `charge.dispute.closed`.
5. In the test preview, open **Team area → Products & Education**, choose the Complete Guide, and attach the sandbox Product ID and Price ID. Review the edition in Unboxed Reader, confirm description and access terms, and publish. Publication checks require the private edition and a verified, matching Stripe price. In the Stripe Dashboard’s business/public details, confirm the support contact, statement descriptor and public name. In Customer emails, review the **Successful payments** and **Refunds** receipt settings. Stripe hosts receipts; the separate Resend message links to the member library and does not attach the publication.
6. Use test accounts and Stripe’s test cards. Exercise guest-to-account continuation, email verification, payment success, cancellation and resumption, expiry, a delayed confirmation, a failed payment, a refund, and a dispute. Resend the same webhook and check that one order, one entitlement and one confirmation result. Try opening the publication from a second, unentitled account and confirm the original PDF is never returned. Use **Orders & Sales → Reconcile with Stripe** for a known order whose payment succeeded without fulfilment. No refund, payment, or entitlement is created merely by visiting a return URL.

## Production remains off until approved

Repeat the account, product/price, receipt and public business review in Stripe **live** mode only after test acceptance and separate release approval. The production webhook URL has the same path on the production domain; use a separate live endpoint secret and live API key scoped to the Netlify **Production** context. Preview code refuses live credentials. Production checkout is off unless deliberately approved via `EDUCATION_LIVE_CHECKOUT=approved` and matching live configuration. Before enabling it, confirm final customer terms, digital-delivery and cancellation disclosures, tax treatment and the refund/dispute access policy with the business’s qualified adviser. Do not substitute generic website terms for approved purchase terms or treat the sandbox as proof of legal compliance.

The product page shows format, total catalogue price, account and internet requirements, controls, individual-use terms and support. In live mode, explicit immediate-access consent and acknowledgement of the cancellation consequence are separate unchecked controls, are recorded with the order and are acknowledged in the transactional confirmation. Confirm this copy and transaction flow for each applicable market before going live.

The implemented access policy for approval is: full refunds and open or lost disputes withdraw access from **that order only**; partial refunds leave access in place; a resolved dispute in the merchant’s favour can restore access. A separate purchase, valid grant or active benefit is evaluated independently. Sales report confirmed order totals and subtract recorded refunds; they are not a calculation of Stripe fees, tax remittances or bank payouts.

## Private publications and versions

Private PDFs are kept in Netlify Blobs. Document metadata, access, reading state and order history are stored in Netlify Database. No separate document conversion or storage provider was enabled. The reader produces one watermarked raster page and a text alternative per authorised request. Private responses use `no-store` and `noindex`. Watermark references resolve via the team area, never disclose a buyer’s email on the page, and do not prevent screenshots, photography or determined copying. The built-in reader can omit print controls; it cannot make external copying or printing impossible. Text alternatives depend on the source document’s text layer; image-only pages need authored text alternatives for full accessibility.

Administrators can upload PDFs and artwork up to 4 MB per file through the team area. Original PDFs are private; a product’s public cover and optional sample image are intentional disclosures. Publish a new edition separately: order items retain their purchase terms and original edition, and grants that include updates permit later releases. Hiding or archiving a product takes it off sale but does not disable eligible library access. Upload limits or high-volume rendering should be reviewed against workload before expanding the catalogue; no new paid infrastructure is required for this initial implementation.

The app can later reuse the same verified account identity and entitlement evaluation. Membership benefits already refer to existing tiers, and the model can distinguish course grants from purchases. No placeholder learning UI, course accreditation claims, recurring billing or new paywall is present.
