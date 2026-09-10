import React, { useActionState } from "react";
import * as actions from "@/lib/actions";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import LabeledTextField from "@/features/auth/LabeledTextField";

function CreateAccountForm() {
  const [formState, action] = useActionState(actions.createAccount, {
    errors: {},
  });

  return (
    <form action={action} className="flex flex-col gap-4">
      <LabeledTextField
        name={"name"}
        label="Name"
        type="text"
        isInvalid={!!formState.errors.name}
        errorMessage={formState.errors.name?.join(", ")}
      />
      <LabeledTextField
        label="Email"
        type="email"
        name={"email"}
        isInvalid={!!formState.errors.email}
        errorMessage={formState.errors.email?.join(", ")}
      />
      <LabeledTextField
        label="Password"
        type="password"
        name={"password"}
        isInvalid={!!formState.errors.password}
        errorMessage={formState.errors.password?.join(", ")}
      />
      <p className="text-danger">{formState.errors._form}</p>
      <FormSubmitButton>Create Account</FormSubmitButton>
    </form>
  );
}

export default CreateAccountForm;
