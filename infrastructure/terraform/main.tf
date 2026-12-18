terraform {
  required_version = ">= 1.6"
  required_providers {
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.17.0"
    }
  }
}

variable "local_context" {
  type    = string
  default = "kind-reconcileai"
  validation {
    condition     = contains(["kind-reconcileai", "docker-desktop", "minikube"], var.local_context)
    error_message = "A local development context is required."
  }
}

variable "tag" {
  type = string
  validation {
    condition     = can(regex("^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$", var.tag))
    error_message = "Provide a local image tag."
  }
}

provider "helm" {
  kubernetes {
    config_path    = pathexpand("~/.kube/config")
    config_context = var.local_context
  }
}

resource "helm_release" "app" {
  name             = "reconcileai"
  namespace        = "reconcileai"
  create_namespace = false
  chart            = "${path.module}/../helm/reconcileai"
  atomic           = true
  cleanup_on_fail  = true
  wait             = true
  timeout          = 300
  set {
    name  = "tag"
    value = var.tag
    type  = "string"
  }
  set {
    name  = "revision"
    value = sha256(join("", [for f in sort(tolist(fileset("${path.module}/../helm/reconcileai", "**"))) : filesha256("${path.module}/../helm/reconcileai/${f}")]))
  }
}
