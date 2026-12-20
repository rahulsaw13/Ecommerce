-- ============================================================
-- DukanSarthi DB Fixes – 2026-08-01
-- Server: 72.61.242.55
-- Database: dukaansarthi_app_clone
-- All changes applied to production (erp-dev.dukaansarthi.com)
-- ============================================================

-- ============================================================
-- 1. Fix vasy_message_setting: type column must match Java constant
--    MessageConstant.TYPE_MERCHANT_TO_CUSTOMER = "merchant_to_customer"
--    MessageConstant.TYPE_VASY_TO_MERCHANT     = "vasy_to_merchant"
--    Old values used Title Case with spaces → WhatsApp gate never fired
-- ============================================================
UPDATE vasy_message_setting SET type = 'merchant_to_customer' WHERE type = 'Merchant To Customer';
-- 12 rows updated

UPDATE vasy_message_setting SET type = 'vasy_to_merchant' WHERE type = 'Vasy To Merchant';
-- 3 rows updated

-- ============================================================
-- 2. Fix merchant_message_setting: same type mismatch + NULL branch_id
-- ============================================================
UPDATE merchant_message_setting SET type = 'merchant_to_customer' WHERE type = 'Merchant To Customer';
-- 2969 rows updated

UPDATE merchant_message_setting SET type = 'vasy_to_merchant' WHERE type = 'Vasy To Merchant';
-- 33 rows updated

-- branch_id was NULL for company 6889 rows → findByEventAndTypeAndCompanyIdAndBranchId returned null
UPDATE merchant_message_setting
SET branch_id = 6889
WHERE company_id = 6889 AND branch_id IS NULL;
-- 13 rows updated

-- ============================================================
-- 3. sms_template: Fix id=349 (company 6889, NEW_INVOICE/whatsapp)
--    Error: Meta API "number of localizable_params (5) does not match expected (4)"
--    Fix: removed 5th param #DATE_AND_TIME#
--    Error: Meta API "header: Format mismatch, expected DOCUMENT, received UNKNOWN"
--    Fix: enabled document header
--    (These updates were made BEFORE the templates were deleted below)
-- ============================================================
UPDATE sms_template
SET
    text_message     = 'Dear #CUSTOMER_NAME#, Thank you for shopping with #COMPANY_NAME#. Bill No: #INVOICE_NUMBER#, Amount: #TOTAL_AMOUNT#.',
    whatsapp_message = 'Dear #CUSTOMER_NAME#, Thank you for shopping with #COMPANY_NAME#. Bill No: #INVOICE_NUMBER#, Amount: #TOTAL_AMOUNT#.'
WHERE sms_template_id = 349;

UPDATE sms_template
SET
    has_header    = 1,
    header_type   = 'Document',
    header_option = 'INVOICE_PDF'
WHERE sms_template_id = 349;

-- ============================================================
-- 4. Replace 3 old WhatsApp templates (349, 350, 351) for company 6889
--    with 2 corrected templates (318=NEW_INVOICE, 319=unpaid_sales_reminder)
-- ============================================================

-- Delete old templates
DELETE FROM sms_template WHERE sms_template_id IN (349, 350, 351);
-- 3 rows deleted

-- Insert template 319: unpaid_sales_reminder (WhatsApp, no PDF header)
INSERT INTO public.sms_template (
    sms_template_id, alterby_id, branch_id, company_id, created_by, created_on,
    is_checked, is_default, is_deleted, modify_on, sender_id, sms_for,
    sms_template_name, sms_type, template_id, text_message, whatsapp_message,
    route, type, button_option, has_button, has_header, header_option, header_type
)
VALUES (
    319, 6889, 6889, 6889, 6889, null, 1, 1, 0, null, 'VSYERP', 'user',
    'due_payment_1', 'unpaid_sales_reminder', 'due_payment_1',
    'Dear #CUSTOMER_NAME#,

Thank you for shopping with Sriram Mart.

Bill No: #INVOICE_NUMBER#
Amount Due: #TOTAL_AMOUNT#
Due Date: #DATE_AND_TIME#

We appreciate your business and look forward to serving you again.

Regards,
Sriram Mart',
    'Dear #CUSTOMER_NAME#,

Thank you for shopping with Sriram Mart.

Bill No: #INVOICE_NUMBER#
Amount Due: #TOTAL_AMOUNT#
Due Date: #DATE_AND_TIME#

We appreciate your business and look forward to serving you again.

Regards,
Sriram Mart',
    4, 'whatsapp', null, 0, 0, null, 'None'
);

-- Insert template 318: NEW_INVOICE (WhatsApp, with Invoice PDF header)
INSERT INTO public.sms_template (
    sms_template_id, alterby_id, branch_id, company_id, created_by, created_on,
    is_checked, is_default, is_deleted, modify_on, sender_id, sms_for,
    sms_template_name, sms_type, template_id, text_message, whatsapp_message,
    route, type, button_option, has_button, has_header, header_option, header_type
)
VALUES (
    318, 6889, 6889, 6889, 6889, null, 1, 1, 0, null, null, null,
    'purchase_receipt_1', 'NEW_INVOICE', '', '',
    'Dear #CUSTOMER_NAME#,

Thank you for shopping with Sriram Mart.

Bill No: #INVOICE_NUMBER#
Amount Paid: ?#TOTAL_AMOUNT#
Date: #DATE_AND_TIME#

We appreciate your business and look forward to serving you again.

Regards,
Sriram Mart',
    4, 'whatsapp', '', 0, 1, 'INVOICE_PDF', 'Document'
);

-- ============================================================
-- 5. Insert OTP SMS template for company 6889
--    DLT template_id: 1207165211546923153 | sender: SRMMRT
--    Template text uses {0} as OTP placeholder (auto-replaced by sendViaSmsIndiaHub)
-- ============================================================

-- Ensure OTP sms_type exists
INSERT INTO sms_type (sms_type, is_deleted)
SELECT 'OTP', 0 WHERE NOT EXISTS (SELECT 1 FROM sms_type WHERE sms_type = 'OTP');

-- Insert OTP template (gets auto ID = 352)
INSERT INTO sms_template (
    company_id, branch_id, type, sms_type, sms_for,
    is_default, is_deleted, template_id, sender_id,
    text_message, whatsapp_message, route
)
VALUES (
    6889, 6889, 'sms', 'OTP', 'user',
    1, 0,
    '1207165211546923153',
    'SRMMRT',
    'Welcome to the Srirammart.Your OTP for login is {0}. Please don''t share it with anyone.',
    '',
    4
);
-- sms_template_id = 352

-- ============================================================
-- 6. Enable Reelo integration for company 6889 (SriramMart)
--    company_setting type='reelo', value=1 → enables Reelo loyalty points/rewards
-- ============================================================
INSERT INTO public.company_setting (company_setting_id, company_id, type, value, add_value, branch_id, user_id, last_synced)
VALUES (55469, 6889, 'reelo', 1, null, 6889, 6889, null);
-- Already applied to DB on 2026-08-01

-- ============================================================
-- VERIFICATION QUERIES
-- ============================================================
-- SELECT sms_template_id, company_id, sms_type, type, template_id, sender_id, text_message
-- FROM sms_template WHERE company_id = 6889 ORDER BY sms_template_id;
--
-- SELECT type, COUNT(*) FROM vasy_message_setting GROUP BY type;
-- SELECT type, COUNT(*) FROM merchant_message_setting GROUP BY type ORDER BY type;

-- ============================================================
-- SERVER CONFIG CHANGE (not a DB change — done in setenv.sh)
-- File: /opt/tomcat/bin/setenv.sh on 72.61.242.55
-- Changed: -DJASPER_REPORT_PATH=/opt/dukansarthi/report  (empty dir → blank POS bills)
-- To:      -DJASPER_REPORT_PATH=/opt/tomcat/webapps/ROOT/report  (actual JRXML location)
-- Tomcat was restarted after this change (new PID: 961356)
-- ============================================================

-- ============================================================
-- 7. Fix 500 on /manager/internaltransfer (2026-08-02)
--    Root cause: InternalTransferVo entity has @Column(name="status") but
--    internal_transfer_transaction table was missing the column.
--    JPA's columnDefinition only affects table creation, not existing tables.
--    Fix: add column with same default as the entity's columnDefinition
-- ============================================================
ALTER TABLE internal_transfer_transaction ADD COLUMN status varchar(20) DEFAULT 'PENDING';
-- Applied to dukaansarthi_app_clone on 72.61.242.55, 2026-08-02
-- No WAR redeployment needed — pure DB fix

-- ============================================================
-- PENDING (requires new WAR deploy)
-- MessageConstant.java source already has TYPE_MERCHANT_TO_CUSTOMER = "Merchant To Customer"
-- Deployed WAR has "merchant_to_customer" (older build)
-- Build started: 2026-08-01, target: vyaparerp-2.0.1.war
-- After build: scp WAR to server + restart Tomcat + revert DB types back to 'Merchant To Customer'
-- ============================================================

-- ============================================================
-- Wallet Feature – 2026-08-16
-- Run on dukaansarthi_app_clone on 72.61.242.55 before deploying new WAR
-- ============================================================

-- Enable wallet toggle on ecommerce_tenants table
ALTER TABLE ecommerce_tenants ADD COLUMN IF NOT EXISTS wallet_enabled boolean DEFAULT false;

-- Track wallet usage per order
ALTER TABLE ecommerce_orders ADD COLUMN IF NOT EXISTS wallet_amount_used double precision DEFAULT 0;

-- contact.wallet_balance already exists — no migration needed
-- ============================================================

-- ============================================================
-- Razorpay Online Payment – 2026-08-16
-- NO schema changes required — uses existing payment_integration table.
-- Admin must configure Razorpay Key ID + Key Secret in DukanSarthi:
--   Settings → Payment → Razorpay → enter keyId and keySecret for branchId
-- The ecommerce endpoints read keys via PaymentSettingService.getPaymentIntegrationByBranchIdAndType(branchId, "razorpay")
-- New ecommerce API endpoints (no auth required, resolved by X-Tenant-Domain header):
--   POST /api/v1/ecommerce/payment/create_order   { user_id, amount }
--   POST /api/v1/ecommerce/payment/verify          { razorpay_order_id, razorpay_payment_id, razorpay_signature, type, ecom_order_id|user_id }
-- type="order" marks ecommerce_orders.payment_status="paid"
-- type="wallet" calls contactRepo.rechargeWallet(contactId, amount)
-- ============================================================

-- 2026-09-27: delivery_partner location tracking columns
ALTER TABLE delivery_partner
  ADD COLUMN IF NOT EXISTS current_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS current_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS current_heading DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS current_speed_kmh DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMP;
