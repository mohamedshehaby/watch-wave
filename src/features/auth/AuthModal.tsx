"use client";
import React from "react";
import { Modal } from "@heroui/react";
import { useTranslations } from "next-intl";
import AuthForm from "@/features/auth/AuthForm";

interface AuthModalProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

function AuthModal({ isOpen, onOpenChange }: AuthModalProps) {
  const t = useTranslations("auth.client");
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Container>
        <Modal.Dialog aria-label={t("signIn")} className="overflow-hidden rounded-md border-none bg-page p-0 shadow-none">
          <AuthForm titleAs="h2" />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export default AuthModal;
