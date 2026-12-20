// utils
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import * as yup from "yup";
import { useFormik } from "formik";
import { Toast } from "primereact/toast";

// Components
import UserLoader from '@userpage-pages/UserLoader';
import Header from '@common/Header';
import Footer from '@common/Footer';
import { allApi, allApiWithHeaderToken } from "@api/api";
import { API_CONSTANTS } from "@constants/apiurl";
import InputTextComponent from "@common/InputTextComponent";

const initialData = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: ""
};

const ChangePasswordPage = () => {
  const { t } = useTranslation("msg");
  const [data, setData] = useState(initialData);
  const navigate = useNavigate();
  const [loader, setLoader] = useState(false);
  const [menuList, setMenuList] = useState([]);
  const [footerRangeList, setFooterRangeList] = useState([]);
  const toast = useRef(null);

  // Forgot password state
  const [forgotStep, setForgotStep] = useState(0); // 0=hidden, 1=phone, 2=otp, 3=new password
  const [fpPhone, setFpPhone] = useState('');
  const [fpOtp, setFpOtp] = useState('');
  const [fpNewPass, setFpNewPass] = useState('');
  const [fpConfirmPass, setFpConfirmPass] = useState('');
  const [fpLoading, setFpLoading] = useState(false);
  const [fpShowNew, setFpShowNew] = useState(false);
  const [fpShowConfirm, setFpShowConfirm] = useState(false);

  const handleSearch = (query) => {};

  const handleFpSendOtp = () => {
    if (!fpPhone || fpPhone.length < 10) {
      toast.current.show({ severity: 'error', summary: 'Error', detail: 'Enter a valid phone number', life: 3000 });
      return;
    }
    setFpLoading(true);
    allApi.post('user_dashboard/send_login_otp', { phone: fpPhone })
      .then(() => setForgotStep(2))
      .catch(() => toast.current.show({ severity: 'error', summary: 'Error', detail: 'Failed to send OTP', life: 3000 }))
      .finally(() => setFpLoading(false));
  };

  const handleFpVerifyOtp = () => {
    if (!fpOtp || fpOtp.length !== 6) {
      toast.current.show({ severity: 'error', summary: 'Error', detail: 'Enter the 6-digit OTP', life: 3000 });
      return;
    }
    setForgotStep(3);
  };

  const handleFpResetPassword = () => {
    if (!fpNewPass || fpNewPass.length < 6) {
      toast.current.show({ severity: 'error', summary: 'Error', detail: 'Password must be at least 6 characters', life: 3000 });
      return;
    }
    if (fpNewPass !== fpConfirmPass) {
      toast.current.show({ severity: 'error', summary: 'Error', detail: 'Passwords do not match', life: 3000 });
      return;
    }
    setFpLoading(true);
    allApi.post('user_dashboard/reset_password_by_otp', { phone: fpPhone, otp: fpOtp, new_password: fpNewPass })
      .then(() => {
        toast.current.show({ severity: 'success', summary: 'Success', detail: 'Password reset successfully. Please log in.', life: 3000 });
        setForgotStep(0);
        setFpPhone(''); setFpOtp(''); setFpNewPass(''); setFpConfirmPass('');
        setTimeout(() => navigate('/sign-in'), 2500);
      })
      .catch((err) => {
        toast.current.show({ severity: 'error', summary: 'Error', detail: err?.response?.data?.message || 'Reset failed', life: 3000 });
      })
      .finally(() => setFpLoading(false));
  };

  const validationSchema = yup.object().shape({
    currentPassword: yup
      .string()
      .required(t("current_password_is_required")),
    newPassword: yup
      .string()
      .min(6, t("please_enter_password_more_then_6_characters"))
      .max(20, t("please_enter_password_less_then_20_characters"))
      .required(t("new_password_is_required")),
    confirmPassword: yup
      .string()
      .oneOf([yup.ref("newPassword")], t("confirm_password_and_new_password_should_be_same"))
      .required(t("confirm_password_is_required")),
  });

  const onHandleSubmit = async (value) => {
    setLoader(true);
    const userDetails = JSON.parse(localStorage.getItem('userDetails') || '{}');
    let body = {
      user_id: String(userDetails?.id || ''),
      current_password: value?.currentPassword,
      password: value?.newPassword,
      password_confirmation: value?.confirmPassword
    };

    allApiWithHeaderToken(API_CONSTANTS.CHANGE_PASSWORD_URL, body, "put")
      .then((response) => {
        if (response.status === 200) {
          toast.current.show({
            severity: "success",
            summary: t("success"),
            detail: response?.data?.message || t("password_changed_successfully"),
            life: 3000,
          });
          setTimeout(() => {
            navigate("/");
          }, 3000);
        }
      })
      .catch((err) => {
        toast.current.show({
          severity: "error",
          summary: t("error"),
          detail: err?.response?.data?.error || err?.response?.data?.errors || t("password_change_failed"),
          life: 3000,
        });
      })
      .finally(() => {
        setLoader(false);
      });
  };

  const fetchMenuList = () => {
    setLoader(true);
    allApi(API_CONSTANTS.MENU_LIST_URL, "", "get")
      .then((response) => {
        if (response.status === 200) {
          let data = response?.data?.filter((item, index) => index <= 6);
          setFooterRangeList(data);
          data.push({ name: "About Us" });
          setMenuList(data);
        }
      })
      .catch((err) => {
        setLoader(false);
      })
      .finally(() => {
        setLoader(false);
      });
  };

  useEffect(() => {
    fetchMenuList();
  }, []);

  const formik = useFormik({
    initialValues: data,
    onSubmit: onHandleSubmit,
    validationSchema: validationSchema,
    enableReinitialize: true,
    validateOnBlur: true,
  });

  const { values, errors, handleSubmit, handleChange, touched, resetForm } = formik;

  return (
    <>
      <Toast ref={toast} position="top-right" style={{ scale: '0.7' }} />
      {loader ? <UserLoader /> :
        <>
          <Header onSearch={handleSearch} />
          <div className="min-h-screen flex mt-16 flex-col items-center bg-white px-6 py-12">
            <div className="text-center mb-8">
              <h1 className="text-3xl text-[#1D2E43] font-[playfair] font-bold">{t("change_password")}</h1>
              <div className="text-sm text-gray-600 mt-2">
                <span className="hover:cursor-pointer" onClick={() => { navigate("/") }}>{t("home")}</span>
                <span className="mx-1 text-[11px]">&gt;</span>
                <span>{t("change_password")}</span>
              </div>
            </div>

            <div className="w-full max-w-md">
              <h2 className="text-2xl text-[#1D2E43] mb-6 font-[playfair]">{t("update_password")}</h2>
              <div className="space-y-4">
                <InputTextComponent
                  value={values?.currentPassword}
                  onChange={handleChange}
                  type="password"
                  placeholder={t("current_password")}
                  name="currentPassword"
                  error={errors?.currentPassword}
                  touched={touched?.currentPassword}
                  className="text-[0.8rem] rounded-none w-full border border-gray-300 px-4 py-2 focus:outline-none focus:ring-1 focus:ring-gray-700"
                />
                <InputTextComponent
                  value={values?.newPassword}
                  onChange={handleChange}
                  type="password"
                  placeholder={t("new_password")}
                  name="newPassword"
                  error={errors?.newPassword}
                  touched={touched?.newPassword}
                  className="text-[0.8rem] rounded-none w-full border border-gray-300 px-4 py-2 focus:outline-none focus:ring-1 focus:ring-gray-700"
                />
                <InputTextComponent
                  value={values?.confirmPassword}
                  onChange={handleChange}
                  type="password"
                  placeholder={t("confirm_new_password")}
                  name="confirmPassword"
                  error={errors?.confirmPassword}
                  touched={touched?.confirmPassword}
                  className="text-[0.8rem] rounded-none w-full border border-gray-300 px-4 py-2 focus:outline-none focus:ring-1 focus:ring-gray-700"
                />

                <button
                  type="submit"
                  onClick={() => handleSubmit()}
                  className="text-black w-full text-[1.1rem] font-[playfair] hover:bg-white border border-[#caa446] px-6 py-2 rounded-md hover:text-[#cca438] hover:border hover:border-[#caa446]"
                  style={{ background: 'linear-gradient(rgb(255, 193, 7) 0%, rgb(255, 213, 79) 100%)' }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'white'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'linear-gradient(rgb(255, 193, 7) 0%, rgb(255, 213, 79) 100%)'}
                >
                  {t("change_password")}
                </button>
                <div className="text-center mt-3">
                  <button
                    type="button"
                    onClick={() => setForgotStep(1)}
                    className="text-sm text-[#caa446] hover:underline"
                  >
                    Forgot your password?
                  </button>
                </div>

                {/* Forgot password inline flow */}
                {forgotStep > 0 && (
                  <div className="mt-6 border border-gray-200 rounded-lg p-5 bg-gray-50">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-base font-semibold text-[#1D2E43]">Reset Password</h3>
                      <button onClick={() => { setForgotStep(0); setFpPhone(''); setFpOtp(''); setFpNewPass(''); setFpConfirmPass(''); }} className="text-gray-400 hover:text-gray-600 text-lg leading-none">&times;</button>
                    </div>

                    {/* Step indicator */}
                    <div className="flex gap-2 mb-5">
                      {['Phone', 'OTP', 'New Password'].map((label, i) => (
                        <div key={i} className="flex items-center gap-1">
                          <span className={`w-5 h-5 rounded-full text-xs flex items-center justify-center font-bold ${forgotStep > i ? 'bg-[#FFC107] text-black' : 'bg-gray-200 text-gray-500'}`}>{i + 1}</span>
                          <span className={`text-xs ${forgotStep > i ? 'text-[#1D2E43]' : 'text-gray-400'}`}>{label}</span>
                          {i < 2 && <span className="text-gray-300 text-xs mx-1">›</span>}
                        </div>
                      ))}
                    </div>

                    {forgotStep === 1 && (
                      <div className="space-y-3">
                        <p className="text-xs text-gray-500">Enter your registered phone number to receive an OTP.</p>
                        <input
                          type="tel"
                          value={fpPhone}
                          onChange={(e) => setFpPhone(e.target.value)}
                          placeholder="Phone number"
                          maxLength={10}
                          className="text-sm w-full border border-gray-300 px-4 py-2 rounded focus:outline-none focus:ring-1 focus:ring-gray-700"
                        />
                        <button
                          onClick={handleFpSendOtp}
                          disabled={fpLoading}
                          className="w-full py-2 text-sm font-medium rounded text-black"
                          style={{ background: 'linear-gradient(rgb(255,193,7) 0%, rgb(255,213,79) 100%)' }}
                        >
                          {fpLoading ? 'Sending…' : 'Send OTP'}
                        </button>
                      </div>
                    )}

                    {forgotStep === 2 && (
                      <div className="space-y-3">
                        <p className="text-xs text-gray-500">Enter the 6-digit OTP sent to <strong>{fpPhone}</strong>.</p>
                        <input
                          type="text"
                          value={fpOtp}
                          onChange={(e) => setFpOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="6-digit OTP"
                          className="text-sm w-full border border-gray-300 px-4 py-2 rounded focus:outline-none focus:ring-1 focus:ring-gray-700 tracking-widest text-center"
                        />
                        <button
                          onClick={handleFpVerifyOtp}
                          className="w-full py-2 text-sm font-medium rounded text-black"
                          style={{ background: 'linear-gradient(rgb(255,193,7) 0%, rgb(255,213,79) 100%)' }}
                        >
                          Verify OTP
                        </button>
                        <button onClick={() => { setFpOtp(''); handleFpSendOtp(); }} className="w-full text-xs text-[#caa446] hover:underline">Resend OTP</button>
                      </div>
                    )}

                    {forgotStep === 3 && (
                      <div className="space-y-3">
                        <p className="text-xs text-gray-500">Set your new password.</p>
                        <div className="relative">
                          <input
                            type={fpShowNew ? 'text' : 'password'}
                            value={fpNewPass}
                            onChange={(e) => setFpNewPass(e.target.value)}
                            placeholder="New password (min 6 chars)"
                            className="text-sm w-full border border-gray-300 px-4 py-2 pr-10 rounded focus:outline-none focus:ring-1 focus:ring-gray-700"
                          />
                          <button
                            type="button"
                            onClick={() => setFpShowNew(v => !v)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                            tabIndex={-1}
                          >
                            <i className={fpShowNew ? 'ri-eye-off-line' : 'ri-eye-line'} style={{ fontSize: '1rem' }} />
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type={fpShowConfirm ? 'text' : 'password'}
                            value={fpConfirmPass}
                            onChange={(e) => setFpConfirmPass(e.target.value)}
                            placeholder="Confirm new password"
                            className="text-sm w-full border border-gray-300 px-4 py-2 pr-10 rounded focus:outline-none focus:ring-1 focus:ring-gray-700"
                          />
                          <button
                            type="button"
                            onClick={() => setFpShowConfirm(v => !v)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                            tabIndex={-1}
                          >
                            <i className={fpShowConfirm ? 'ri-eye-off-line' : 'ri-eye-line'} style={{ fontSize: '1rem' }} />
                          </button>
                        </div>
                        <button
                          onClick={handleFpResetPassword}
                          disabled={fpLoading}
                          className="w-full py-2 text-sm font-medium rounded text-black"
                          style={{ background: 'linear-gradient(rgb(255,193,7) 0%, rgb(255,213,79) 100%)' }}
                        >
                          {fpLoading ? 'Resetting…' : 'Reset Password'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
          <Footer data={footerRangeList} />
        </>
      }
    </>
  )
}

export default ChangePasswordPage;
