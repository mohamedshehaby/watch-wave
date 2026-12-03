"use client";
import React from "react";
import { Modal } from "@heroui/react";
import AuthForm from "@/features/auth/AuthForm";

interface AuthModalProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

function AuthModal({ isOpen, onOpenChange }: AuthModalProps) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Container>
        <Modal.Dialog aria-label="Sign in" className="overflow-hidden rounded-md border-none bg-zinc-900 p-0 shadow-none">
          <AuthForm />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export default AuthModal;
